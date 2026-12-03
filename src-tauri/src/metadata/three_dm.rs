//! 3DM (3dmgame.com) game metadata + news source.
//!
//! 3DM exposes no public API: the game library pages are server-rendered HTML at
//! `https://www.3dmgame.com/games/{slug}/`, where the slug is the lower-cased
//! English title with spaces removed (`cyberpunk2077`).
//!
//! Resolving a title therefore never uses a search endpoint (their search page is
//! client-rendered and returns an empty shell). Instead we generate slug candidates
//! from the English title and take the first page that yields a parseable game block.
//!
//! A single page carries everything we need - Chinese + English title, genre,
//! developer, publisher, per-platform release dates, an editorial score and a user
//! score with voter count - plus the latest news headlines for the game, so one
//! request feeds both the metadata and the news features.

use crate::models::GameLink;
use std::sync::OnceLock;

use super::igdb::MetadataComparison;

/// A news headline pulled from the game's 3DM hub page.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ThreeDmNews {
    pub title: String,
    pub url: String,
    /// `YYYY-MM` parsed from the article URL path (`/news/202611/…`).
    pub date: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct ThreeDmGame {
    /// Chinese title, e.g. `赛博朋克2077`.
    pub title_cn: String,
    /// Original title, e.g. `Cyberpunk 2077`. Empty when the page has no `（…）` pair.
    pub title_en: Option<String>,
    pub genres: Vec<String>,
    pub developer: Option<String>,
    pub publisher: Option<String>,
    pub platforms: Vec<String>,
    /// `(YYYY-MM-DD, platform)` pairs in page order.
    pub releases: Vec<(String, String)>,
    /// 3DM's own editorial score, 0-10.
    pub critic_score: Option<f32>,
    /// Player score, 0-10.
    pub community_score: Option<f32>,
    pub community_count: Option<u32>,
    pub cover_image: Option<String>,
    pub description: Option<String>,
    pub news: Vec<ThreeDmNews>,
}

impl ThreeDmGame {
    /// Parses a 3DM game hub page. Returns `Err` when the page is not a game hub
    /// (404 page, news article, or a layout change that removed the info block).
    pub fn parse_game_page(html: &str) -> Result<Self, String> {
        let (title_cn, title_en) = parse_titles(html)
            .ok_or_else(|| "3DM page has no game title block (not a game hub page?)".to_string())?;

        let mut game = ThreeDmGame {
            title_cn,
            title_en,
            ..Default::default()
        };

        game.genres = parse_label(html, "类型")
            .map(|v| {
                v.split(['、', '/', '，', ','])
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default();
        game.developer = parse_label(html, "制作").filter(|s| !s.is_empty());
        game.publisher = parse_label(html, "发行").filter(|s| !s.is_empty());
        game.platforms = parse_platforms(html);
        game.releases = parse_releases(html);

        let (editorial, community) = parse_scores(html);
        game.critic_score = editorial;
        game.community_score = community;
        game.community_count = parse_voter_count(html);
        game.cover_image = parse_cover(html);
        game.description = parse_description(html);
        game.news = parse_news(html);

        Ok(game)
    }

    /// Builds the candidates we try against `/games/{slug}/`, most likely first.
    ///
    /// `Cyberpunk 2077` -> `cyberpunk2077`, `cyberpunk-2077`.
    /// Titles that are already Chinese produce no usable slug (their URL keeps the
    /// English name), so we require at least one ASCII letter/digit.
    pub fn slug_candidates(title: &str) -> Vec<String> {
        let lowered = title.trim().to_lowercase();
        // Drop edition noise so "Cyberpunk 2077: Ultimate Edition" still resolves.
        let cleaned: String = lowered
            .replace("game of the year edition", " ")
            .replace("definitive edition", " ")
            .replace("deluxe edition", " ")
            .replace("ultimate edition", " ")
            .replace("enhanced edition", " ");
        let kept: String = cleaned
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == ' ' || c == '-' { c } else { ' ' })
            .collect();
        let words: Vec<&str> = kept.split_whitespace().collect();
        if words.is_empty() {
            return Vec::new();
        }
        let joined = words.join("");
        let hyphenated = words.join("-");
        let mut out = vec![joined];
        if hyphenated != out[0] {
            out.push(hyphenated);
        }
        out.retain(|s| s.chars().any(|c| c.is_ascii_alphanumeric()));
        out
    }

    /// Fetches and parses `/games/{slug}/`.
    pub async fn fetch_by_slug(slug: &str) -> Result<Self, String> {
        let url = format!("https://www.3dmgame.com/games/{}/", slug);
        let resp = crate::http::client()
            .get(&url)
            .header("Referer", "https://www.3dmgame.com/")
            .send()
            .await
            .map_err(|e| format!("3DM request failed: {}", e))?;

        if !resp.status().is_success() {
            return Err(format!("3DM returned status {}", resp.status()));
        }

        let html = resp
            .text()
            .await
            .map_err(|e| format!("3DM response decode failed: {}", e))?;
        // A soft 404 still answers 200 with a ~2 KB shell; real hub pages are >100 KB.
        if html.len() < 20_000 {
            return Err(format!("3DM has no hub page for slug '{}'", slug));
        }
        Self::parse_game_page(&html)
    }

    /// Maps headlines onto the shared news shape so the existing news tab can render
    /// them without a second component.
    pub fn to_news_items(&self) -> Vec<crate::metadata::steam::SteamNewsItem> {
        self.news
            .iter()
            .map(|n| {
                // `date` is `YYYY-MM`; anchor to the first day of that month.
                let epoch = n
                    .date
                    .as_deref()
                    .and_then(|d| chrono::NaiveDate::parse_from_str(&format!("{}-01", d), "%Y-%m-%d").ok())
                    .and_then(|d| d.and_hms_opt(0, 0, 0))
                    .map(|dt| dt.and_utc().timestamp())
                    .unwrap_or(0);
                crate::metadata::steam::SteamNewsItem {
                    gid: n.url.clone(),
                    title: n.title.clone(),
                    url: n.url.clone(),
                    author: "3DM".to_string(),
                    // Headlines only in the hub listing; the body lives behind the link.
                    contents: String::new(),
                    date: epoch,
                    feedlabel: Some("3DM".to_string()),
                    image_url: None,
                    category: Some("NEWS".to_string()),
                }
            })
            .collect()
    }

    /// Extracts the slug from a pasted hub URL, e.g.
    /// `https://www.3dmgame.com/games/eldenring/` -> `eldenring`.
    pub fn slug_from_url(url: &str) -> Option<String> {
        let caps = re(r"3dmgame\.com/games/([a-z0-9\-]+)").captures(url.trim())?;
        Some(caps.get(1)?.as_str().to_string())
    }

    /// Resolves a title through slug candidates. Stops at the first hub page whose
    /// Chinese title matches, so a wrong slug cannot attach another game's data.
    pub async fn fetch_by_title(title: &str) -> Result<Self, String> {
        let mut last_err = format!("3DM: no slug candidate for '{}'", title);
        for slug in Self::slug_candidates(title) {
            match Self::fetch_by_slug(&slug).await {
                Ok(game) => {
                    if super::scores::ScoreEnrichmentEngine::is_safe_title_match(
                        title,
                        game.title_en.as_deref().unwrap_or(&game.title_cn),
                    ) || super::scores::ScoreEnrichmentEngine::is_safe_title_match(title, &game.title_cn)
                    {
                        return Ok(game);
                    }
                    last_err = format!("3DM slug '{}' resolved a different game", slug);
                }
                Err(e) => last_err = e,
            }
        }
        Err(last_err)
    }

    /// Maps onto the shared provider-agnostic shape used by IGDB / Steam.
    pub fn to_metadata(&self) -> MetadataComparison {
        let links = {
            let mut v = vec![GameLink {
                title: "3DM 游戏库".to_string(),
                url: format!(
                    "https://www.3dmgame.com/games/{}/",
                    Self::slug_candidates(self.title_en.as_deref().unwrap_or(&self.title_cn))
                        .into_iter()
                        .next()
                        .unwrap_or_default()
                ),
            }];
            if let Some(news) = self.news.first() {
                v.push(GameLink {
                    title: "3DM 资讯".to_string(),
                    url: news.url.clone(),
                });
            }
            v
        };

        MetadataComparison {
            provider: "3DM".to_string(),
            title: Some(self.title_cn.clone()),
            description: self.description.clone(),
            developer: self.developer.clone(),
            publisher: self.publisher.clone(),
            release_date: self.releases.first().map(|(d, _)| d.clone()),
            genres: self.genres.clone(),
            tags: Vec::new(),
            features: Vec::new(),
            // Scores are 0-10 on 3DM; the app stores 0-100.
            critic_score: self.critic_score.map(|s| (s * 10.0).round() as u32),
            community_score: self.community_score.map(|s| (s * 10.0).round() as u32),
            age_rating: None,
            series: None,
            cover_image: self.cover_image.clone(),
            background_image: None,
            links,
        }
    }
}

// ---------------------------------------------------------------------------
// Parsing helpers. All of them are string-in / value-out so they can be unit
// tested against a saved fixture without any network access.
// ---------------------------------------------------------------------------

/// Compiles each pattern once per process; `Regex` is cheap to clone (internally
/// reference counted) so callers get an owned value.
fn re(pattern: &'static str) -> regex::Regex {
    static CACHE: OnceLock<std::sync::Mutex<std::collections::HashMap<&'static str, regex::Regex>>> =
        OnceLock::new();
    let map = CACHE.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()));
    let mut guard = map.lock().unwrap();
    guard
        .entry(pattern)
        .or_insert_with(|| regex::Regex::new(pattern).expect("valid regex"))
        .clone()
}

fn strip_tags(input: &str) -> String {
    let no_tags = re(r"<[^>]*>").replace_all(input, " ");
    decode_entities(&no_tags)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn decode_entities(input: &str) -> String {
    input
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

/// `<div class="h3">赛博朋克2077<span>（Cyberpunk 2077）</span></div>` or the newer
/// `<div class="bt"><h1>艾尔登法环</h1><span>（Elden Ring）</span></div>`.
fn parse_titles(html: &str) -> Option<(String, Option<String>)> {
    let caps = re(r#"(?s)<div class="(?:h3|bt)">\s*(?:<h1>)?([^<]+?)(?:</h1>)?\s*<span>[（(]([^）)]*)[）)]</span>"#)
        .captures(html)?;
    let cn = decode_entities(caps.get(1)?.as_str()).trim().to_string();
    let en = decode_entities(caps.get(2)?.as_str()).trim().to_string();
    if cn.is_empty() {
        return None;
    }
    Some((cn, if en.is_empty() { None } else { Some(en) }))
}

/// `<li>类型：动作角色</li>`
fn parse_label(html: &str, label: &str) -> Option<String> {
    let pattern = format!(r"<li>{}：([^<]*)</li>", regex::escape(label));
    let re = regex::Regex::new(&pattern).ok()?;
    let caps = re.captures(html)?;
    let value = decode_entities(caps.get(1)?.as_str()).trim().to_string();
    if value.is_empty() { None } else { Some(value) }
}

/// `<li>平台：<span class="sp1"><a class="on">PC</a><a>Switch</a>…</span></li>`
fn parse_platforms(html: &str) -> Vec<String> {
    let Some(caps) = re(r#"(?s)<li>平台：<span class="sp1">(.*?)</span></li>"#).captures(html) else {
        return Vec::new();
    };
    re(r"<a[^>]*>([^<]+)</a>")
        .captures_iter(caps.get(1).map(|m| m.as_str()).unwrap_or(""))
        .map(|c| decode_entities(&c[1]).trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// `<li>发售：<span class="sp2"><a>2020年12月10日 ( PC ) </a>…</span></li>`
fn parse_releases(html: &str) -> Vec<(String, String)> {
    let Some(caps) = re(r#"(?s)<li>发售：<span class="sp2">(.*?)</span></li>"#).captures(html) else {
        return Vec::new();
    };
    re(r"<a>([^<]+)</a>")
        .captures_iter(caps.get(1).map(|m| m.as_str()).unwrap_or(""))
        .filter_map(|c| parse_release(&decode_entities(&c[1])))
        .collect()
}

/// `2020年12月10日 ( PC )` -> `("2020-12-10", "PC")`
fn parse_release(raw: &str) -> Option<(String, String)> {
    let caps = re(r"(\d{4})年(\d{1,2})月(\d{1,2})日").captures(raw)?;
    let date = format!(
        "{}-{:0>2}-{:0>2}",
        caps.get(1)?.as_str(),
        caps.get(2)?.as_str(),
        caps.get(3)?.as_str()
    );
    let platform = re(r"[（(]\s*([^）)]+?)\s*[）)]")
        .captures(raw)
        .map(|c| c[1].trim().to_string())
        .unwrap_or_default();
    Some((date, platform))
}

/// 3DM ships at least two hub layouts and each nests the two scores differently:
///
/// * classic (`/games/cyberpunk2077/`):
///   `<span class="percent number1">9.0</span>` / `<span class="percent number2">7.8</span>`
/// * newer (`/games/eldenring/`):
///   `<div class="Gmpc"><p>3DM游戏评测</p><span>7.5</span></div>` /
///   `<div class="processingbar"><font>8.8</font></div>`
///
/// Returns `(editorial, community)`.
fn parse_scores(html: &str) -> (Option<f32>, Option<f32>) {
    let editorial = re(r#"<span class="percent number1">([\d.]+)</span>"#)
        .captures(html)
        .or_else(|| {
            re(r#"(?s)<div class="Gmpc">.*?<span>([\d.]+)</span>"#).captures(html)
        })
        .and_then(|c| c.get(1).and_then(|m| m.as_str().parse().ok()));

    let community = re(r#"<span class="percent number2">([\d.]+)</span>"#)
        .captures(html)
        .or_else(|| {
            re(r#"(?s)<div class="processingbar">\s*<font>([\d.]+)</font>"#).captures(html)
        })
        .and_then(|c| c.get(1).and_then(|m| m.as_str().parse().ok()));

    (editorial, community)
}

/// `已有 <i>5326</i> 人评分` (classic) or `已有<span class="num1">1059</span>人评分` (newer).
fn parse_voter_count(html: &str) -> Option<u32> {
    let caps = re(r#"已有\s*(?:<i>|<span class="num1">)(\d+)"#).captures(html)?;
    caps.get(1)?.as_str().parse().ok()
}

fn parse_cover(html: &str) -> Option<String> {
    let caps = re(r#"<div class="img"><img[^>]*data-original="([^"]+)""#)
        .captures(html)
        .or_else(|| re(r#"data-original="(https://img\.3dmgame\.com[^"]+)""#).captures(html))?;
    Some(caps.get(1)?.as_str().to_string())
}

/// `<div class="ptext"><p>…</p></div>`
fn parse_description(html: &str) -> Option<String> {
    let caps = re(r#"(?s)<div class="ptext">\s*<p>(.*?)</p>"#).captures(html)?;
    let text = strip_tags(caps.get(1)?.as_str());
    if text.is_empty() { None } else { Some(text) }
}

/// Article links inside the hub page. Titles live in the anchor text; the
/// publication month is recoverable from `/news/YYYYMM/…`.
fn parse_news(html: &str) -> Vec<ThreeDmNews> {
    let mut out: Vec<ThreeDmNews> = Vec::new();
    // Anchor text is not reliably a direct child of `<a>`: some entries wrap the
    // title in nested spans or start on the next source line, so we take the
    // markup between the opening tag and `</a>` and flatten it.
    for caps in re(r#"href="(https://www\.3dmgame\.com/news/(\d{4})(\d{2})/\d+\.html)""#).captures_iter(html)
    {
        let tag = caps.get(0).expect("whole match");
        let rest = &html[tag.end()..];
        let Some(close) = rest.find("</a>") else { continue };
        // `rest` still contains the remainder of the opening `<a …>` tag, so skip
        // past its `>` before flattening the anchor body.
        let body = &rest[..close];
        let body = body.find('>').map_or(body, |i| &body[i + 1..]);
        let title = strip_tags(body);
        let url = caps[1].to_string();
        if title.chars().count() < 4 || out.iter().any(|n| n.url == url) {
            continue;
        }
        out.push(ThreeDmNews {
            title,
            url,
            date: Some(format!("{}-{}", &caps[2], &caps[3])),
        });
        if out.len() >= 10 {
            break;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE: &str = include_str!("fixtures/3dm_cyberpunk2077.html");
    /// Second hub layout (`div.bt` + `div.Gmpc`), captured from `/games/eldenring/`.
    const FIXTURE_NEW: &str = include_str!("fixtures/3dm_eldenring.html");

    #[test]
    fn parses_newer_hub_layout() {
        let game = ThreeDmGame::parse_game_page(FIXTURE_NEW).expect("template B parses");
        assert_eq!(game.title_cn, "艾尔登法环");
        assert_eq!(game.title_en.as_deref(), Some("Elden Ring"));
        assert_eq!(game.genres, vec!["动作游戏".to_string()]);
        assert_eq!(game.critic_score, Some(7.5));
        assert_eq!(game.community_score, Some(8.8));
        assert_eq!(game.community_count, Some(1059));
        assert!(game.platforms.contains(&"PC".to_string()));
        // 发行 follows 平台 in this layout; the label scan must not depend on order.
        assert_eq!(game.publisher.as_deref(), Some("万代南梦宫"));
        assert!(game.releases.iter().any(|(d, p)| d == "2022-02-25" && p == "PC"));
    }

    #[test]
    fn parses_identity_block() {
        let game = ThreeDmGame::parse_game_page(FIXTURE).expect("fixture parses");
        assert_eq!(game.title_cn, "赛博朋克2077");
        assert_eq!(game.title_en.as_deref(), Some("Cyberpunk 2077"));
        assert_eq!(game.developer.as_deref(), Some("CD PROJEKT RED"));
        assert_eq!(game.publisher.as_deref(), Some("CD Projekt RED"));
        assert_eq!(game.genres, vec!["动作角色".to_string()]);
    }

    #[test]
    fn parses_platforms_and_releases() {
        let game = ThreeDmGame::parse_game_page(FIXTURE).unwrap();
        assert_eq!(
            game.platforms,
            vec!["PC", "Switch", "PS4", "XBOXONE", "PS5", "XboxSeriesX"]
        );
        assert_eq!(game.releases.len(), 6);
        assert_eq!(game.releases[0], ("2020-12-10".to_string(), "PC".to_string()));
        assert_eq!(game.releases[1], ("2025-06-05".to_string(), "Switch".to_string()));
    }

    #[test]
    fn parses_scores_and_voters() {
        let game = ThreeDmGame::parse_game_page(FIXTURE).unwrap();
        assert_eq!(game.critic_score, Some(9.0));
        assert_eq!(game.community_score, Some(7.8));
        assert_eq!(game.community_count, Some(5326));
    }

    #[test]
    fn parses_description_and_cover() {
        let game = ThreeDmGame::parse_game_page(FIXTURE).unwrap();
        assert!(game
            .description
            .as_deref()
            .unwrap_or_default()
            .contains("夜之城"));
        assert!(game
            .cover_image
            .as_deref()
            .unwrap_or_default()
            .starts_with("https://img.3dmgame.com/"));
    }

    #[test]
    fn parses_news_with_dates() {
        let game = ThreeDmGame::parse_game_page(FIXTURE).unwrap();
        assert!(!game.news.is_empty(), "fixture should contain news links");
        let first = &game.news[0];
        assert!(first.url.starts_with("https://www.3dmgame.com/news/"));
        assert!(first.title.chars().count() >= 4);
        assert!(first.date.as_deref().unwrap_or_default().len() == 7);
    }

    #[test]
    fn maps_scores_to_hundred_scale() {
        let game = ThreeDmGame::parse_game_page(FIXTURE).unwrap();
        let meta = game.to_metadata();
        assert_eq!(meta.provider, "3DM");
        assert_eq!(meta.critic_score, Some(90));
        assert_eq!(meta.community_score, Some(78));
        assert_eq!(meta.release_date.as_deref(), Some("2020-12-10"));
    }

    #[test]
    fn rejects_non_game_pages() {
        assert!(ThreeDmGame::parse_game_page("<html><body>404</body></html>").is_err());
    }

    #[test]
    fn slug_candidates_cover_both_styles() {
        assert_eq!(
            ThreeDmGame::slug_candidates("Cyberpunk 2077"),
            vec!["cyberpunk2077".to_string(), "cyberpunk-2077".to_string()]
        );
        assert_eq!(
            ThreeDmGame::slug_candidates("Baldur's Gate 3"),
            vec!["baldursgate3".to_string(), "baldur-s-gate-3".to_string()]
        );
        assert!(ThreeDmGame::slug_candidates("鬼谷八荒").is_empty());
    }

    #[test]
    fn prints_sample_output() {
        let game = ThreeDmGame::parse_game_page(FIXTURE).unwrap();
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({
            "title_cn": game.title_cn,
            "title_en": game.title_en,
            "genres": game.genres,
            "platforms": game.platforms,
            "releases": game.releases,
            "critic_score": game.critic_score,
            "community_score": game.community_score,
            "community_count": game.community_count,
            "description": game.description,
            "news": game.news.iter().take(3).collect::<Vec<_>>(),
        })).unwrap());
    }
}
