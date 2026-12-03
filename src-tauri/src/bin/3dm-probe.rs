//! Terminal probe for the 3DM metadata + news parser.
//!
//! ```text
//! cargo run --bin 3dm-probe -- cyberpunk2077
//! cargo run --bin 3dm-probe -- "Cyberpunk 2077"
//! ```
//!
//! Prints exactly what `ThreeDmGame::fetch_by_slug` returns, so the parser can be
//! eyeballed against the live site without launching the app.

use aionite_lib::metadata::three_dm::ThreeDmGame;

#[tokio::main]
async fn main() {
    let arg = std::env::args().nth(1).unwrap_or_else(|| "cyberpunk2077".into());

    // A bare slug looks like `cyberpunk2077` / `elden-ring`; anything with a space
    // or non-ASCII characters is treated as a title to be slugified.
    let slugs: Vec<String> = if arg.contains(' ') || !arg.is_ascii() {
        ThreeDmGame::slug_candidates(&arg)
    } else {
        vec![arg.clone()]
    };

    if slugs.is_empty() {
        eprintln!("no slug candidate for {:?}", arg);
        std::process::exit(2);
    }

    for slug in slugs {
        println!("→ trying https://www.3dmgame.com/games/{}/", slug);
        match ThreeDmGame::fetch_by_slug(&slug).await {
            Ok(game) => {
                let payload = serde_json::json!({
                    "slug": slug,
                    "title_cn": game.title_cn,
                    "title_en": game.title_en,
                    "genres": game.genres,
                    "developer": game.developer,
                    "publisher": game.publisher,
                    "platforms": game.platforms,
                    "releases": game.releases,
                    "critic_score": game.critic_score,
                    "community_score": game.community_score,
                    "community_count": game.community_count,
                    "cover_image": game.cover_image,
                    "description": game.description,
                    "news": game.news,
                    "news_items_for_ui": game.to_news_items().iter().take(2).collect::<Vec<_>>(),
                    "mapped": game.to_metadata(),
                });
                println!("{}", serde_json::to_string_pretty(&payload).unwrap_or_default());
                return;
            }
            Err(e) => eprintln!("   miss: {}", e),
        }
    }

    eprintln!("nothing found for {:?}", arg);
    std::process::exit(1);
}
