use crate::models::{Achievement, Game, GameTrailer};
use serde_json::Value;

pub struct SteamMetadataFetcher;

async fn fetch_app_details(appid: &str, base_url: &str) -> Result<(Value, &'static str), String> {
    let client = crate::http::client();
    let mut last_error = None;

    for language in ["schinese", "english"] {
        let url = format!("{}?appids={}&l={}", base_url, appid, language);
        let result: Result<(Value, &'static str), String> = async {
            let resp = client
                .get(&url)
                .header("User-Agent", "OpenPlay/0.1.0")
                .send()
                .await
                .map_err(|e| e.to_string())?
                .error_for_status()
                .map_err(|e| e.to_string())?;

            let json: Value = resp.json().await.map_err(|e| e.to_string())?;
            let app_obj = json
                .get(appid)
                .ok_or_else(|| "Appid not found in response".to_string())?;

            if !app_obj
                .get("success")
                .and_then(|v| v.as_bool())
                .unwrap_or(false)
            {
                return Err("Steam API reported success: false".to_string());
            }

            Ok((
                app_obj
                    .get("data")
                    .cloned()
                    .ok_or_else(|| "Data field missing".to_string())?,
                language,
            ))
        }
        .await;

        match result {
            Ok(data) => return Ok(data),
            Err(error) => last_error = Some(error),
        }
    }

    Err(last_error.unwrap_or_else(|| "Steam API request failed".to_string()))
}

fn contains_han(text: &str) -> bool {
    text.chars()
        .any(|character| ('\u{4E00}'..='\u{9FFF}').contains(&character))
}

fn news_item_contains_han(item: &Value) -> bool {
    let title = item.get("title").and_then(|value| value.as_str()).unwrap_or("");
    let contents = item
        .get("contents")
        .and_then(|value| value.as_str())
        .unwrap_or("");
    let text = format!("{}\n{}", title, contents);

    if text
        .chars()
        .any(|character| ('\u{3040}'..='\u{30FF}').contains(&character))
    {
        return false;
    }

    let han_count = text.chars().filter(|character| {
        ('\u{4E00}'..='\u{9FFF}').contains(character)
    }).count();
    let meaningful_count = text
        .chars()
        .filter(|character| character.is_alphanumeric())
        .count();

    han_count >= 4 && han_count * 5 >= meaningful_count
}

fn is_russian_news(item: &Value) -> bool {
    let title = item.get("title").and_then(|value| value.as_str()).unwrap_or("");
    let contents = item
        .get("contents")
        .and_then(|value| value.as_str())
        .unwrap_or("");
    let feedname = item
        .get("feedname")
        .and_then(|value| value.as_str())
        .unwrap_or("");
    let feedlabel = item
        .get("feedlabel")
        .and_then(|value| value.as_str())
        .unwrap_or("");
    let is_cyrillic = |text: &str| {
        text.chars()
            .any(|character| ('\u{0400}'..='\u{04FF}').contains(&character))
    };

    feedname.to_lowercase().contains(".ru")
        || feedlabel.to_lowercase().contains(".ru")
        || is_cyrillic(title)
        || is_cyrillic(contents)
}

fn prefer_chinese_news(items: Vec<Value>) -> Vec<Value> {
    if items.iter().any(news_item_contains_han) {
        items
            .into_iter()
            .filter(news_item_contains_han)
            .collect()
    } else {
        items
    }
}

async fn fetch_steam_community_text(url: &str) -> Result<String, String> {
    crate::http::client()
        .get(url)
        .header("Cookie", "Steam_Language=schinese")
        .header("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8")
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        )
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .text()
        .await
        .map_err(|e| e.to_string())
}

fn strip_html_tags(html: &str) -> String {
    let with_paragraph_breaks = html.replace("</p>", "\n");
    let mut result = String::with_capacity(with_paragraph_breaks.len());
    let mut in_tag = false;
    for ch in with_paragraph_breaks.chars() {
        if ch == '<' {
            in_tag = true;
        } else if ch == '>' {
            in_tag = false;
        } else if !in_tag {
            result.push(ch);
        }
    }
    result.trim().to_string()
}

fn parse_chinese_date(date_str: &str) -> i64 {
    let cleaned = date_str.replace(' ', "");
    if !cleaned.contains("月") || !cleaned.contains("日") {
        return 0;
    }

    let current_year = chrono::Utc::now().format("%Y").to_string().parse::<i32>().unwrap_or(2026);
    let mut year = current_year;
    let mut month = 1;
    let mut day = 1;
    if let Some(y) = cleaned.find("年") {
        if let Ok(y) = cleaned[..y].parse::<i32>() {
            year = y;
        }
        let rest = &cleaned[y + "年".len()..];
        if let Some(m) = rest.find("月") {
            if let Ok(m) = rest[..m].parse::<i32>() {
                month = m;
            }
            let rest = &rest[m + "月".len()..];
            if let Some(d) = rest.find("日") {
                if let Ok(d) = rest[..d].parse::<i32>() {
                    day = d;
                }
            }
        }
    } else if let Some(m) = cleaned.find("月") {
        if let Ok(m) = cleaned[..m].parse::<i32>() {
            month = m;
        }
        let rest = &cleaned[m + "月".len()..];
        if let Some(d) = rest.find("日") {
            if let Ok(d) = rest[..d].parse::<i32>() {
                day = d;
            }
        }
    }

    chrono::NaiveDate::from_ymd_opt(year as i32, month as u32, day as u32)
        .and_then(|date| date.and_hms_opt(0, 0, 0))
        .and_then(|dt| chrono::TimeZone::from_local_datetime(&chrono::Utc, &dt).single())
        .map(|dt| dt.timestamp())
        .unwrap_or(0)
}

fn parse_steam_community_announcements(html: &str) -> Vec<Value> {
    let mut items = Vec::new();
    let card_pattern = regex::Regex::new(
        r#"data-modal-content-url="([^"]+)"[^>]*>[\s\S]*?apphub_CardContentNewsTitle">([^<]+)</div>[\s\S]*?apphub_CardContentNewsDate">([^<]+)</div>[\s\S]*?apphub_CardContentNewsDesc">\s*<div class="apphub_CardTextContent">([\s\S]*?)</div>\s*</div>[\s\S]*?apphub_CardContentAuthorName[^>]*>([^<]+)<"#,
    ).unwrap();

    for cap in card_pattern.captures_iter(html) {
        let url = cap[1].to_string();
        let title = cap[2].to_string();
        let date_str = cap[3].to_string();
        let content_html = cap[4].to_string();
        let author = cap[5].to_string();

        let contents = strip_html_tags(&content_html);
        let date = parse_chinese_date(&date_str);

        items.push(serde_json::json!({
            "gid": url.split('/').last().unwrap_or("").to_string(),
            "title": title,
            "url": url,
            "author": author,
            "contents": contents,
            "date": date,
            "feedlabel": "Community Announcements",
            "feedname": "steam_community_announcements",
        }));
    }
    items
}

impl SteamMetadataFetcher {
    pub async fn fetch_metadata_for_appid(appid: &str) -> Result<PartialSteamMetadata, String> {
        let (data, language) =
            fetch_app_details(appid, "https://store.steampowered.com/api/appdetails").await?;
        let client = crate::http::client();
        let title = localized_title(&data, language);

        // 1. Description (Steam Store rich HTML)
        // Prefer `about_the_game` because it contains the true rich game overview without
        // promotional sales pitches and edition comparison bundles (Deluxe, Gold, etc.)
        let about_desc = data
            .get("about_the_game")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.to_string());

        let detailed_desc = data
            .get("detailed_description")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.to_string());

        let short_desc = data
            .get("short_description")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.to_string());

        let description = about_desc.or(detailed_desc).or(short_desc);

        // 2. Developers & Publishers
        let developer = data
            .get("developers")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        let publisher = data
            .get("publishers")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        // 3. Release Date
        let release_date = data
            .get("release_date")
            .and_then(|v| v.get("date"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        // 4. Critic Score (Metacritic)
        let critic_score = data
            .get("metacritic")
            .and_then(|v| v.get("score"))
            .and_then(|v| v.as_u64())
            .map(|s| s as u32);

        // 4b. Community Score from Steam User Reviews API
        let reviews_url = format!(
            "https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?appid={}&num_per_page=0",
            appid
        );
        let mut community_score: Option<u32> = None;
        if let Ok(rev_resp) = client.get(&reviews_url).header("User-Agent", "OpenPlay/0.1.0").send().await {
            if let Ok(rev_json) = rev_resp.json::<Value>().await {
                if let Some(summary) = rev_json.get("response").and_then(|r| r.get("query_summary")) {
                    let pos = summary.get("total_positive").and_then(|v| v.as_u64()).unwrap_or(0);
                    let neg = summary.get("total_negative").and_then(|v| v.as_u64()).unwrap_or(0);
                    let total = pos + neg;
                    if total > 0 {
                        community_score = Some(((pos as f64 / total as f64) * 100.0).round() as u32);
                    }
                }
            }
        }

        // 5. Genres
        let mut genres = Vec::new();
        if let Some(genre_arr) = data.get("genres").and_then(|v| v.as_array()) {
            for g in genre_arr {
                if let Some(desc) = g.get("description").and_then(|v| v.as_str()) {
                    genres.push(desc.to_string());
                }
            }
        }

        // 6. Features / Categories
        let mut features = Vec::new();
        if let Some(cat_arr) = data.get("categories").and_then(|v| v.as_array()) {
            for c in cat_arr {
                if let Some(desc) = c.get("description").and_then(|v| v.as_str()) {
                    features.push(desc.to_string());
                }
            }
        }

        // 7. Platforms
        let mut platforms = Vec::new();
        if let Some(p_obj) = data.get("platforms") {
            if p_obj.get("windows").and_then(|v| v.as_bool()).unwrap_or(false) {
                platforms.push("Windows".to_string());
            }
            if p_obj.get("linux").and_then(|v| v.as_bool()).unwrap_or(false) {
                platforms.push("Linux".to_string());
            }
            if p_obj.get("mac").and_then(|v| v.as_bool()).unwrap_or(false) {
                platforms.push("Macintosh".to_string());
            }
        }

        // 8. Screenshots
        let mut screenshots = Vec::new();
        if let Some(screen_arr) = data.get("screenshots").and_then(|v| v.as_array()) {
            for s in screen_arr {
                if let Some(p) = s.get("path_full").and_then(|v| v.as_str()) {
                    screenshots.push(p.to_string());
                }
            }
        }

        // 9. Trailers are not auto-imported with metadata (only imported on-demand via fetch_store_trailers)
        let trailers = Vec::new();

        // 10. Age Rating
        let age_rating = if let Some(req_age) = data.get("required_age").and_then(|v| v.as_u64()) {
            if req_age > 0 {
                Some(format!("PEGI {}", req_age))
            } else {
                None
            }
        } else {
            None
        };

        // 11. Artwork (Vertical library poster with fallback to header_image/capsule, and high-res background_raw)
        let header_image = data
            .get("header_image")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        let capsule_image = data
            .get("capsule_image")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        let background_raw = data
            .get("background_raw")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        let background = data
            .get("background")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        let library_600 = format!(
            "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{}/library_600x900_2x.jpg",
            appid
        );
        let library_hero = format!(
            "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{}/library_hero.jpg",
            appid
        );

        // Fast probe vertical poster with 1.5s timeout
        let cover_image = if client
            .head(&library_600)
            .timeout(std::time::Duration::from_millis(1500))
            .send()
            .await
            .map(|r| r.status().is_success())
            .unwrap_or(false)
        {
            Some(library_600)
        } else {
            header_image.or(capsule_image)
        };

        let background_image = background_raw
            .or(background)
            .or_else(|| Some(library_hero));

        Ok(PartialSteamMetadata {
            title,
            description,
            developer,
            publisher,
            release_date,
            community_score: community_score.or(critic_score),
            critic_score,
            genres,
            features,
            platforms,
            screenshots,
            trailers,
            age_rating,
            cover_image,
            background_image,
        })
    }

    /// Fetches live player count directly from Steam Web API
    pub async fn fetch_current_players(appid: &str) -> Result<u32, String> {
        let url = format!(
            "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid={}",
            appid
        );

        let client = crate::http::client();

        let resp = client
            .get(&url)
            .header("User-Agent", "OpenPlay/0.1.0")
            .send()
            .await
            .map_err(|e| e.to_string())?;

        let json: Value = resp.json().await.map_err(|e| e.to_string())?;
        let count = json
            .get("response")
            .and_then(|r| r.get("player_count"))
            .and_then(|c| c.as_u64())
            .unwrap_or(0);

        Ok(count as u32)
    }

    /// Fetches latest news items and changelogs from Steam News API
    pub async fn fetch_game_news(appid: &str) -> Result<Vec<SteamNewsItem>, String> {
        let client = crate::http::client();

        // 1. First priority: fetch official developer announcements & patch notes
        let official_url = format!(
            "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid={}&count=15&maxlength=4000&feeds=steam_community_announcements",
            appid
        );

        let mut raw_items = Vec::new();
        if let Ok(resp) = client.get(&official_url).header("User-Agent", "OpenPlay/0.1.0").send().await {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(arr) = json.get("appnews").and_then(|a| a.get("newsitems")).and_then(|v| v.as_array()) {
                    raw_items = arr.clone();
                }
            }
        }

        // 2. Fallback if no official community announcements exist: fetch general feed
        if raw_items.is_empty() {
            let general_url = format!(
                "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid={}&count=15&maxlength=4000",
                appid
            );
            if let Ok(resp) = client.get(&general_url).header("User-Agent", "OpenPlay/0.1.0").send().await {
                if let Ok(json) = resp.json::<Value>().await {
                    if let Some(arr) = json.get("appnews").and_then(|a| a.get("newsitems")).and_then(|v| v.as_array()) {
                        raw_items = arr.clone();
                    }
                }
            }
        }

        // 3. Fetch community announcements page for Chinese originals
        let community_url = format!("https://steamcommunity.com/app/{}/allnews/", appid);
        let community_items = match fetch_steam_community_text(&community_url).await {
            Ok(html) => parse_steam_community_announcements(&html),
            Err(_) => Vec::new(),
        };

        if !community_items.is_empty() {
            raw_items = community_items;
        }

        if raw_items.is_empty() {
            return Ok(Vec::new());
        }
        let raw_items = raw_items
            .into_iter()
            .filter(|item| !is_russian_news(item))
            .collect::<Vec<_>>();
        let raw_items = prefer_chinese_news(raw_items);

        let mut items = Vec::new();
        for item in raw_items {
            let gid = item.get("gid").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let title = item.get("title").and_then(|v| v.as_str()).unwrap_or("News Update").to_string();
            let url = item.get("url").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let author = item.get("author").and_then(|v| v.as_str()).unwrap_or("Steam").to_string();
            let contents = item.get("contents").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let date = item.get("date").and_then(|v| v.as_i64()).unwrap_or(0);
            let feedlabel = item.get("feedlabel").and_then(|v| v.as_str()).map(|s| s.to_string());

            // Extract featured announcement banner image from clan image markup or direct URLs
            let mut image_url = None;

            // 1. Check for {STEAM_CLAN_IMAGE}/<path>
            const CLAN_PREFIX: &str = "{STEAM_CLAN_IMAGE}/";
            if let Some(pos) = contents.find(CLAN_PREFIX) {
                let rest = &contents[pos + CLAN_PREFIX.len()..];
                let end = rest
                    .find(|c: char| c.is_whitespace() || c == ']' || c == '"' || c == '\'' || c == '}')
                    .unwrap_or(rest.len());
                let img_path = rest[..end].trim();
                if !img_path.is_empty() {
                    image_url = Some(format!("https://clan.akamai.steamstatic.com/images/{}", img_path));
                }
            }

            // 2. Check for [img]...[/img] BBCode
            if image_url.is_none() {
                if let Some(start_tag) = contents.find("[img]") {
                    let rest = &contents[start_tag + 5..];
                    if let Some(end_tag) = rest.find("[/img]") {
                        let candidate = rest[..end_tag].trim();
                        if candidate.starts_with(CLAN_PREFIX) {
                            let img_path = candidate[CLAN_PREFIX.len()..].trim();
                            image_url = Some(format!("https://clan.akamai.steamstatic.com/images/{}", img_path));
                        } else if candidate.starts_with("http://") || candidate.starts_with("https://") {
                            image_url = Some(candidate.to_string());
                        }
                    }
                }
            }

            // 3. Check for direct image URLs ending in an image extension
            if image_url.is_none() {
                let lower = contents.to_lowercase();
                for ext in &[".png", ".jpg", ".jpeg", ".webp"] {
                    if let Some(ext_pos) = lower.find(ext) {
                        let before = &contents[..ext_pos + ext.len()];
                        if let Some(http_pos) = before.rfind("https://").or_else(|| before.rfind("http://")) {
                            let candidate = &contents[http_pos..ext_pos + ext.len()];
                            if !candidate.contains(' ') && !candidate.contains('\n') && !candidate.contains('"') && !candidate.contains('\'') {
                                image_url = Some(candidate.to_string());
                                break;
                            }
                        }
                    }
                }
            }

            // Categorize post
            let title_lower = title.to_lowercase();
            let feed_lower = feedlabel.as_deref().unwrap_or("").to_lowercase();
            let category = if title_lower.contains("major update") || title_lower.contains("state of the game")
                || title.contains("重大更新") || title.contains("游戏状态") {
                Some("MAJOR UPDATE".to_string())
            } else if title_lower.contains("patch") || title_lower.contains("hotfix") || title_lower.contains("v1.") || title_lower.contains("v2.") || title_lower.contains("changelog") || title_lower.contains("notes")
                || title.contains("补丁") || title.contains("更新说明") || title.contains("热修") {
                Some("PATCH NOTES".to_string())
            } else if feed_lower.contains("community") {
                Some("COMMUNITY".to_string())
            } else {
                Some("NEWS".to_string())
            };

            items.push(SteamNewsItem {
                gid,
                title,
                url,
                author,
                contents,
                date,
                feedlabel,
                image_url,
                category,
            });
        }

        Ok(items)
    }

    /// Searches Steam store by game title and returns the best matching appid if found
    pub async fn search_appid_by_title(title: &str) -> Option<String> {
        let trimmed = title.trim();
        if trimmed.is_empty() {
            return None;
        }

        // If the query is already a numeric AppID (e.g. "629820")
        if trimmed.chars().all(|c| c.is_ascii_digit()) {
            return Some(trimmed.to_string());
        }

        let client = crate::http::client();

        // Clean title of trademark / copyright / curly quotes
        let cleaned = trimmed
            .replace('®', "")
            .replace('™', "")
            .replace('©', "")
            .replace('\u{2019}', "'")
            .replace('\u{2018}', "'")
            .trim()
            .to_string();

        let resp = client
            .get("https://store.steampowered.com/api/storesearch/")
            .query(&[("term", cleaned.as_str()), ("l", "english"), ("cc", "US")])
            .header("User-Agent", "OpenPlay/0.1.0")
            .send()
            .await
            .ok()?;

        let json: Value = resp.json().await.ok()?;
        let items = json.get("items").and_then(|i| i.as_array())?;
        if items.is_empty() {
            return None;
        }

        let clean_search = cleaned.to_lowercase();

        // 1. Exact title match (case-insensitive)
        for it in items {
            if let Some(name) = it.get("name").and_then(|v| v.as_str()) {
                let clean_name = name
                    .replace('®', "")
                    .replace('™', "")
                    .replace('©', "")
                    .replace('\u{2019}', "'")
                    .replace('\u{2018}', "'")
                    .trim()
                    .to_lowercase();
                if clean_name == clean_search {
                    if let Some(id) = it.get("id").and_then(|v| v.as_u64()) {
                        return Some(id.to_string());
                    }
                }
            }
        }

        // 2. Fallback to first item in results
        let first = items.first()?;
        let id = first.get("id").and_then(|v| v.as_u64())?;
        Some(id.to_string())
    }

    /// Fetches trailers directly from Steam Store using an appid or by searching game title
    pub async fn fetch_store_trailers(title: &str, appid: Option<&str>) -> Result<Vec<GameTrailer>, String> {
        let client = crate::http::client();

        let resolved_appid = match appid {
            Some(id) if !id.trim().is_empty() && id.trim().chars().all(|c| c.is_ascii_digit()) => {
                id.trim().to_string()
            }
            _ => {
                // Search Steam store by title
                let resp = client
                    .get("https://store.steampowered.com/api/storesearch/")
                    .query(&[("term", title), ("l", "english"), ("cc", "US")])
                    .header("User-Agent", "OpenPlay/0.1.0")
                    .send()
                    .await
                    .map_err(|e| e.to_string())?;

                let json: Value = resp.json().await.map_err(|e| e.to_string())?;
                let found_id = json
                    .get("items")
                    .and_then(|items| items.as_array())
                    .and_then(|arr| arr.first())
                    .and_then(|first| first.get("id"))
                    .and_then(|id| id.as_u64())
                    .ok_or_else(|| format!("No Steam store listing found for '{}'", title))?;

                found_id.to_string()
            }
        };

        // Fetch localized appdetails (Simplified Chinese preferred, English fallback) so trailers
        // match the user's store language when the publisher provides localized videos
        let (data, _language) = fetch_app_details(
            &resolved_appid,
            "https://store.steampowered.com/api/appdetails",
        )
        .await
        .map_err(|e| {
            format!(
                "Could not retrieve store details for appid {}: {}",
                resolved_appid, e
            )
        })?;

        let mut trailers = Vec::new();
        if let Some(movies) = data.get("movies").and_then(|v| v.as_array()) {
            for m in movies {
                let name = m.get("name").and_then(|v| v.as_str()).unwrap_or("Trailer").to_string();
                let mut thumb = m.get("thumbnail").and_then(|v| v.as_str()).unwrap_or("").to_string();
                if thumb.contains("movie.293x165.jpg") {
                    thumb = thumb.replace("movie.293x165.jpg", "movie_600x337.jpg");
                }

                let url = m.get("mp4")
                    .and_then(|v| v.get("max").or_else(|| v.get("480")))
                    .and_then(|v| v.as_str())
                    .or_else(|| {
                        m.get("webm")
                            .and_then(|v| v.get("max").or_else(|| v.get("480")))
                            .and_then(|v| v.as_str())
                    })
                    .or_else(|| m.get("hls_h264").and_then(|v| v.as_str()))
                    .or_else(|| m.get("dash_h264").and_then(|v| v.as_str()))
                    .unwrap_or("")
                    .to_string();

                if !url.is_empty() {
                    trailers.push(GameTrailer {
                        name,
                        thumbnail: thumb,
                        url,
                    });
                }
            }
        }

        Ok(trailers)
    }

    pub fn apply_metadata(game: &mut Game, meta: PartialSteamMetadata) {
        if let Some(title) = meta.title {
            game.title = title;
        }
        if meta.description.is_some() {
            game.description = meta.description;
        }
        if meta.developer.is_some() {
            game.developer = meta.developer;
        }
        if meta.publisher.is_some() {
            game.publisher = meta.publisher;
        }
        if meta.release_date.is_some() {
            game.release_date = meta.release_date;
        }
        if meta.community_score.is_some() {
            game.community_score = meta.community_score;
        }
        if meta.critic_score.is_some() {
            game.critic_score = meta.critic_score;
        }
        if !meta.genres.is_empty() {
            game.genres = meta.genres;
        }
        if !meta.features.is_empty() {
            game.features = meta.features;
        }
        if !meta.platforms.is_empty() {
            game.platforms = meta.platforms;
        }
        if !meta.screenshots.is_empty() {
            game.screenshots = meta.screenshots;
        }
        // Note: Trailers are NOT auto-imported with Steam metadata.
        // Trailers are only imported manually by the user through the trailer menu.
        if meta.age_rating.is_some() {
            game.age_rating = meta.age_rating;
        }
        if meta.cover_image.is_some() && (game.cover_image.is_none() || game.cover_image.as_deref().unwrap_or("").starts_with("data:")) {
            game.cover_image = meta.cover_image;
        }
        if meta.background_image.is_some() && game.background_image.is_none() {
            game.background_image = meta.background_image;
        }
    }

    pub async fn fetch_steam_achievements(
        game_id: &str,
        appid: &str,
        steamid64: Option<&str>,
    ) -> Result<Vec<Achievement>, String> {
        let client = crate::http::client();

        // 1. Fetch Global Achievement Percentages
        let global_url = format!(
            "https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/?gameid={}",
            appid
        );

        let mut rarity_map: std::collections::HashMap<String, f64> = std::collections::HashMap::new();
        if let Ok(resp) = client
            .get(&global_url)
            .header("User-Agent", "OpenPlay/0.1.0")
            .send()
            .await
        {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(list) = json
                    .get("achievementpercentages")
                    .and_then(|ap| ap.get("achievements"))
                    .and_then(|a| a.as_array())
                {
                    for item in list {
                        let name_opt = item.get("name").and_then(|v| v.as_str());
                        let pct_opt = item.get("percent").and_then(|v| {
                            if let Some(f) = v.as_f64() {
                                Some(f)
                            } else if let Some(s) = v.as_str() {
                                s.parse::<f64>().ok()
                            } else {
                                None
                            }
                        });

                        if let (Some(name), Some(pct)) = (name_opt, pct_opt) {
                            let rounded = (pct * 10.0).round() / 10.0;
                            rarity_map.insert(name.to_lowercase(), rounded);
                            rarity_map.insert(name.to_string(), rounded);
                        }
                    }
                }
            }
        }

        // 2. Fetch Personal Achievement XML
        let xml_url = if let Some(sid) = steamid64 {
            format!(
                "https://steamcommunity.com/profiles/{}/stats/{}/?xml=1&l=schinese",
                sid, appid
            )
        } else {
            format!(
                "https://steamcommunity.com/stats/{}/achievements/?xml=1&l=schinese",
                appid
            )
        };

        let xml_text = fetch_steam_community_text(&xml_url)
            .await
            .map_err(|e| format!("Failed to fetch achievements XML: {}", e))?;

        // 3. Parse <achievement ...>...</achievement> blocks
        let ach_re = regex::Regex::new(r#"(?s)<achievement(?:\s+(?P<attrs>[^>]*))?>(?P<content>.*?)</achievement>"#)
            .map_err(|e| e.to_string())?;

        let mut achievements: Vec<Achievement> = Vec::new();

        for cap in ach_re.captures_iter(&xml_text) {
            let attrs = cap.name("attrs").map(|m| m.as_str()).unwrap_or("");
            let content = cap.name("content").map(|m| m.as_str()).unwrap_or("");

            let apiname = extract_tag_value(content, "apiname")
                .or_else(|| extract_tag_value(content, "name"))
                .unwrap_or_default();
            if apiname.is_empty() {
                continue;
            }

            let display_name = extract_tag_value(content, "name").unwrap_or_else(|| apiname.clone());
            let description = extract_tag_value(content, "description");
            // In Steam Community XML:
            // <iconClosed> contains the EARNED / UNLOCKED full-color artwork!
            // <iconOpen> contains the UNEARNED / LOCKED grayscale artwork!
            let icon_unlocked = extract_tag_value(content, "iconClosed").unwrap_or_default();
            let icon_locked = extract_tag_value(content, "iconOpen");

            let is_unlocked = attrs.contains(r#"closed="1""#)
                || attrs.contains(r#"closed='1'"#)
                || attrs.contains("closed=1");

            let unlock_time = if is_unlocked {
                if let Some(ts_str) = extract_tag_value(content, "unlockTimestamp") {
                    if let Ok(ts) = ts_str.parse::<i64>() {
                        if ts > 0 {
                            chrono::DateTime::from_timestamp(ts, 0)
                                .map(|dt| dt.format("%b %d, %Y %H:%M").to_string())
                        } else {
                            None
                        }
                    } else {
                        None
                    }
                } else {
                    None
                }
            } else {
                None
            };

            let rarity = rarity_map
                .get(&apiname)
                .or_else(|| rarity_map.get(&apiname.to_lowercase()))
                .copied()
                .unwrap_or(0.0);

            let is_secret = content.contains("<hidden>1</hidden>")
                || description.as_ref().map(|d| d.trim().is_empty()).unwrap_or(false);

            achievements.push(Achievement {
                game_id: game_id.to_string(),
                api_name: apiname,
                display_name,
                description,
                icon_url: icon_unlocked,
                icon_gray_url: icon_locked,
                is_unlocked,
                unlock_time,
                rarity_percentage: rarity,
                is_secret,
            });
        }

        // 4. Fallback: If XML was empty (or redirected by Steam to HTML), fetch modern SSR JSON from https://steamcommunity.com/achievements/<appid>
        if achievements.is_empty() {
            let html_url = format!(
                "https://steamcommunity.com/achievements/{}?l=schinese",
                appid
            );
            if let Ok(html_text) = fetch_steam_community_text(&html_url).await {
                let ssr_re = regex::Regex::new(r#"id="valve-ssr-data"[^>]*>([\s\S]*?)</script>"#).unwrap();
                    if let Some(cap) = ssr_re.captures(&html_text) {
                        if let Some(json_raw) = cap.get(1) {
                            if let Ok(val) = serde_json::from_str::<Value>(json_raw.as_str()) {
                                let qd_val = val.pointer("/renderContext/queryData");
                                let queries_val = if let Some(Value::String(s)) = qd_val {
                                    serde_json::from_str::<Value>(s).ok().and_then(|v| v.get("queries").cloned())
                                } else if let Some(Value::Object(o)) = qd_val {
                                    o.get("queries").cloned()
                                } else {
                                    None
                                };

                                if let Some(Value::Array(queries)) = queries_val {
                                    // Extract global percentages map by internal_key
                                    let mut local_rarities: std::collections::HashMap<i64, f64> = std::collections::HashMap::new();
                                    for q in &queries {
                                        if let Some(key_arr) = q.get("queryKey").and_then(|k| k.as_array()) {
                                            if key_arr.get(0).and_then(|k| k.as_str()) == Some("achievements")
                                                && key_arr.get(2).and_then(|k| k.as_str()) == Some("globalpercentages")
                                            {
                                                if let Some(pcts_obj) = q.pointer("/state/data/percentages").and_then(|p| p.as_object()) {
                                                    for (k_str, v_num) in pcts_obj {
                                                        if let (Ok(k_int), Some(v_f)) = (k_str.parse::<i64>(), v_num.as_f64()) {
                                                            local_rarities.insert(k_int, (v_f * 10.0).round() / 10.0);
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    // Extract achievement schema
                                    for q in &queries {
                                        if let Some(key_arr) = q.get("queryKey").and_then(|k| k.as_array()) {
                                            if key_arr.get(0).and_then(|k| k.as_str()) == Some("achievements")
                                                && key_arr.get(2).and_then(|k| k.as_str()) == Some("schema_v2")
                                            {
                                                if let Some(groups) = q.pointer("/state/data/groups").and_then(|g| g.as_array()) {
                                                    for grp in groups {
                                                        if let Some(ach_arr) = grp.get("achievements").and_then(|a| a.as_array()) {
                                                            for a in ach_arr {
                                                                let api_name = a.get("api_name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                                                                if api_name.is_empty() {
                                                                    continue;
                                                                }
                                                                let display_name = a.get("name").and_then(|v| v.as_str()).unwrap_or(&api_name).to_string();
                                                                let description = a.get("description").and_then(|v| v.as_str()).map(|s| s.to_string());
                                                                let hidden = a.get("hidden").and_then(|v| v.as_bool()).unwrap_or(false);
                                                                let internal_key = a.get("internal_key").and_then(|v| v.as_i64()).unwrap_or(0);

                                                                let icon_achieved = a.get("icon_achieved").and_then(|v| v.as_str()).unwrap_or("");
                                                                let icon_unachieved = a.get("icon_unachieved").and_then(|v| v.as_str()).unwrap_or("");

                                                                let icon_url = if !icon_achieved.is_empty() {
                                                                    format!("https://shared.fastly.steamstatic.com/community_assets/images/apps/{}/{}", appid, icon_achieved)
                                                                } else {
                                                                    String::new()
                                                                };

                                                                let icon_gray_url = if !icon_unachieved.is_empty() {
                                                                    Some(format!("https://shared.fastly.steamstatic.com/community_assets/images/apps/{}/{}", appid, icon_unachieved))
                                                                } else {
                                                                    None
                                                                };

                                                                let rarity = local_rarities
                                                                    .get(&internal_key)
                                                                    .copied()
                                                                    .or_else(|| rarity_map.get(&api_name).or_else(|| rarity_map.get(&api_name.to_lowercase())).copied())
                                                                    .unwrap_or(0.0);

                                                                achievements.push(Achievement {
                                                                    game_id: game_id.to_string(),
                                                                    api_name,
                                                                    display_name,
                                                                    description,
                                                                    icon_url,
                                                                    icon_gray_url,
                                                                    is_unlocked: false,
                                                                    unlock_time: None,
                                                                    rarity_percentage: rarity,
                                                                    is_secret: hidden,
                                                                });
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
        }

        if steamid64.is_some() && !achievements.is_empty() {
            let localized_url = format!(
                "https://steamcommunity.com/achievements/{}?l=schinese",
                appid
            );
            if let Ok(html_text) = fetch_steam_community_text(&localized_url).await {
                let localized = parse_localized_achievement_schema(&html_text);
                apply_localized_achievement_names(&mut achievements, &localized);
            }
        }

        // Sort: Unlocked first, then by rarity ascending (rarest first), then display_name
        achievements.sort_by(|a, b| {
            b.is_unlocked
                .cmp(&a.is_unlocked)
                .then_with(|| a.rarity_percentage.partial_cmp(&b.rarity_percentage).unwrap_or(std::cmp::Ordering::Equal))
                .then_with(|| a.display_name.cmp(&b.display_name))
        });

        Ok(achievements)
    }
}

fn localized_title(data: &Value, language: &str) -> Option<String> {
    if language != "schinese" {
        return None;
    }
    let title = data.get("name")?.as_str()?.trim();
    if title.is_empty() || !contains_han(title) {
        return None;
    }
    Some(title.to_string())
}

fn parse_localized_achievement_schema(
    html_text: &str,
) -> std::collections::HashMap<String, (String, Option<String>)> {
    let mut localized = std::collections::HashMap::new();
    let Ok(ssr_re) = regex::Regex::new(r#"id="valve-ssr-data"[^>]*>([\s\S]*?)</script>"#) else {
        return localized;
    };
    let Some(cap) = ssr_re.captures(html_text) else {
        return localized;
    };
    let Some(json_raw) = cap.get(1) else {
        return localized;
    };
    let Ok(val) = serde_json::from_str::<Value>(json_raw.as_str()) else {
        return localized;
    };
    let Some(qd_val) = val.pointer("/renderContext/queryData") else {
        return localized;
    };
    let queries_val = if let Value::String(raw) = qd_val {
        serde_json::from_str::<Value>(raw)
            .ok()
            .and_then(|value| value.get("queries").cloned())
    } else if let Value::Object(object) = qd_val {
        object.get("queries").cloned()
    } else {
        None
    };
    let Some(Value::Array(queries)) = queries_val else {
        return localized;
    };

    for query in queries {
        let is_schema = query
            .get("queryKey")
            .and_then(|key| key.as_array())
            .map(|key| {
                key.get(0).and_then(|value| value.as_str()) == Some("achievements")
                    && key.get(2).and_then(|value| value.as_str()) == Some("schema_v2")
            })
            .unwrap_or(false);
        if !is_schema {
            continue;
        }
        let Some(groups) = query
            .pointer("/state/data/groups")
            .and_then(|groups| groups.as_array())
        else {
            continue;
        };
        for group in groups {
            let Some(achievements) = group
                .get("achievements")
                .and_then(|achievements| achievements.as_array())
            else {
                continue;
            };
            for achievement in achievements {
                let Some(api_name) = achievement
                    .get("api_name")
                    .and_then(|value| value.as_str())
                    .filter(|value| !value.is_empty())
                else {
                    continue;
                };
                let display_name = achievement
                    .get("name")
                    .and_then(|value| value.as_str())
                    .unwrap_or(api_name)
                    .to_string();
                let description = achievement
                    .get("description")
                    .and_then(|value| value.as_str())
                    .map(|value| value.to_string());
                localized.insert(api_name.to_string(), (display_name, description));
            }
        }
    }

    localized
}

fn apply_localized_achievement_names(
    achievements: &mut [Achievement],
    localized: &std::collections::HashMap<String, (String, Option<String>)>,
) {
    let normalized = localized
        .iter()
        .map(|(api_name, value)| (api_name.to_ascii_lowercase(), value))
        .collect::<std::collections::HashMap<_, _>>();
    for achievement in achievements {
        if let Some((display_name, description)) =
            normalized.get(&achievement.api_name.to_ascii_lowercase())
        {
            if !display_name.trim().is_empty() {
                achievement.display_name = display_name.clone();
            }
            if let Some(description) = description
                .as_ref()
                .filter(|description| !description.trim().is_empty())
            {
                achievement.description = Some(description.clone());
            }
        }
    }
}

fn extract_tag_value(block: &str, tag: &str) -> Option<String> {
    let open_tag = format!("<{}>", tag);
    let close_tag = format!("</{}>", tag);

    if let Some(start) = block.find(&open_tag) {
        let after_open = &block[start + open_tag.len()..];
        if let Some(end) = after_open.find(&close_tag) {
            let inner = after_open[..end].trim();
            if inner.starts_with("<![CDATA[") && inner.ends_with("]]>") && inner.len() >= 12 {
                return Some(inner[9..inner.len() - 3].trim().to_string());
            } else {
                return Some(inner.to_string());
            }
        }
    }
    None
}

#[derive(Default)]
pub struct PartialSteamMetadata {
    pub title: Option<String>,
    pub description: Option<String>,
    pub developer: Option<String>,
    pub publisher: Option<String>,
    pub release_date: Option<String>,
    pub community_score: Option<u32>,
    pub critic_score: Option<u32>,
    pub genres: Vec<String>,
    pub features: Vec<String>,
    pub platforms: Vec<String>,
    pub screenshots: Vec<String>,
    pub trailers: Vec<GameTrailer>,
    pub age_rating: Option<String>,
    pub cover_image: Option<String>,
    pub background_image: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct SteamNewsItem {
    pub gid: String,
    pub title: String,
    pub url: String,
    pub author: String,
    pub contents: String,
    pub date: i64,
    pub feedlabel: Option<String>,
    pub image_url: Option<String>,
    pub category: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use std::thread::{self, JoinHandle};
    use std::time::{Duration, Instant};

    fn spawn_app_details_server(
        responses: Vec<(u16, String)>,
    ) -> (String, JoinHandle<Vec<String>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        listener.set_nonblocking(true).unwrap();

        let handle = thread::spawn(move || {
            let mut requests = Vec::new();
            for (status, body) in responses {
                let deadline = Instant::now() + Duration::from_secs(2);
                let (mut socket, _) = loop {
                    match listener.accept() {
                        Ok(connection) => break connection,
                        Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                            if Instant::now() >= deadline {
                                panic!("timed out waiting for Steam request");
                            }
                            thread::sleep(Duration::from_millis(10));
                        }
                        Err(error) => panic!("failed to accept Steam request: {error}"),
                    }
                };

                let mut reader = BufReader::new(socket.try_clone().unwrap());
                let mut request_line = String::new();
                reader.read_line(&mut request_line).unwrap();
                requests.push(request_line);

                loop {
                    let mut header = String::new();
                    reader.read_line(&mut header).unwrap();
                    if header == "\r\n" {
                        break;
                    }
                }

                let reason = if status == 200 {
                    "OK"
                } else {
                    "Internal Server Error"
                };
                write!(
                    socket,
                    "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
            requests
        });

        (format!("http://{address}"), handle)
    }

    #[test]
    fn prefer_chinese_news_ignores_english_with_chinese_proper_noun() {
        let items = vec![
            serde_json::json!({
                "title": "Elden Ring 艾尔登法环 review",
                "contents": "An English review of the game."
            }),
            serde_json::json!({
                "title": "Another English update",
                "contents": "More English content."
            }),
        ];

        assert_eq!(prefer_chinese_news(items.clone()), items);
    }

    #[test]
    fn prefer_chinese_news_ignores_japanese_kana_news() {
        let items = vec![
            serde_json::json!({
                "title": "新しい冒険の更新",
                "contents": "ゲームの更新情報です。"
            }),
            serde_json::json!({
                "title": "Another Japanese update",
                "contents": "More Japanese content."
            }),
        ];

        assert_eq!(prefer_chinese_news(items.clone()), items);
    }

    #[test]
    fn prefer_chinese_news_keeps_only_chinese_when_available() {
        let items = vec![
            serde_json::json!({ "title": "中文更新", "contents": "中文内容" }),
            serde_json::json!({ "title": "English update", "contents": "English content" }),
        ];

        let preferred = prefer_chinese_news(items);

        assert_eq!(preferred.len(), 1);
        assert_eq!(preferred[0]["title"], "中文更新");
    }

    #[test]
    fn prefer_chinese_news_preserves_original_when_no_chinese() {
        let items = vec![
            serde_json::json!({ "title": "English update", "contents": "English content" }),
            serde_json::json!({ "title": "Another update", "contents": "More content" }),
        ];

        let preferred = prefer_chinese_news(items.clone());

        assert_eq!(preferred, items);
    }

    #[tokio::test]
    async fn fetch_steam_community_text_sets_simplified_chinese_cookie() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            use tokio::io::{AsyncReadExt, AsyncWriteExt};

            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = Vec::new();
            let mut buffer = [0_u8; 1024];
            loop {
                let read = socket.read(&mut buffer).await.unwrap();
                if read == 0 {
                    break;
                }
                request.extend_from_slice(&buffer[..read]);
                if request.windows(4).any(|window| window == b"\r\n\r\n") {
                    break;
                }
            }
            socket
                .write_all(
                    b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok",
                )
                .await
                .unwrap();
            String::from_utf8(request).unwrap()
        });

        let body = fetch_steam_community_text(&format!("http://{address}/stats"))
            .await
            .unwrap();

        assert_eq!(body, "ok");
        let request = server.await.unwrap().to_ascii_lowercase();
        assert!(request.contains("cookie: steam_language=schinese"));
        assert!(request.contains("accept-language: zh-cn"));
    }

    #[test]
    fn parse_localized_achievement_schema_reads_chinese_names() {
        let query_data = serde_json::json!({
            "queries": [{
                "queryKey": ["achievements", "schema", "schema_v2"],
                "state": {
                    "data": {
                        "groups": [{
                            "achievements": [{
                                "api_name": "NEW",
                                "name": "新手",
                                "description": "赚取15,000g"
                            }]
                        }]
                    }
                }
            }]
        })
        .to_string();
        let ssr = serde_json::json!({ "renderContext": { "queryData": query_data } }).to_string();
        let html = format!(
            r#"<script id="valve-ssr-data" type="application/json">{}</script>"#,
            ssr
        );

        let schema = parse_localized_achievement_schema(&html);

        assert_eq!(
            schema.get("NEW"),
            Some(&("新手".to_string(), Some("赚取15,000g".to_string())))
        );
    }

    #[test]
    fn apply_localized_achievement_names_preserves_unlock_state() {
        let mut achievements = vec![Achievement {
            game_id: "game".to_string(),
            api_name: "NEW".to_string(),
            display_name: "Greenhorn".to_string(),
            description: Some("Earn 15,000g".to_string()),
            icon_url: "closed.png".to_string(),
            icon_gray_url: Some("open.png".to_string()),
            is_unlocked: true,
            unlock_time: Some("2026-01-01".to_string()),
            rarity_percentage: 12.5,
            is_secret: false,
        }];
        let mut localized = std::collections::HashMap::new();
        localized.insert(
            "NEW".to_string(),
            ("新手".to_string(), Some("赚取15,000g".to_string())),
        );

        apply_localized_achievement_names(&mut achievements, &localized);

        assert_eq!(achievements[0].display_name, "新手");
        assert_eq!(achievements[0].description.as_deref(), Some("赚取15,000g"));
        assert!(achievements[0].is_unlocked);
        assert_eq!(achievements[0].unlock_time.as_deref(), Some("2026-01-01"));
        assert_eq!(achievements[0].icon_url, "closed.png");
    }

    #[test]
    fn apply_localized_achievement_names_matches_api_name_case_insensitively() {
        let mut achievements = vec![Achievement {
            game_id: "game".to_string(),
            api_name: "ach_001".to_string(),
            display_name: "The Heart's Journey".to_string(),
            description: Some("Escape the Pursuers on the Main Road".to_string()),
            icon_url: String::new(),
            icon_gray_url: None,
            is_unlocked: true,
            unlock_time: None,
            rarity_percentage: 0.0,
            is_secret: false,
        }];
        let mut localized = std::collections::HashMap::new();
        localized.insert(
            "ACH_001".to_string(),
            ("寻心路".to_string(), Some("摆脱官道追兵".to_string())),
        );

        apply_localized_achievement_names(&mut achievements, &localized);

        assert_eq!(achievements[0].display_name, "寻心路");
        assert_eq!(achievements[0].description.as_deref(), Some("摆脱官道追兵"));
        assert!(achievements[0].is_unlocked);
    }

    #[test]
    fn apply_localized_achievement_names_skips_empty_values() {
        let mut achievements = vec![Achievement {
            game_id: "game".to_string(),
            api_name: "VALID".to_string(),
            display_name: "Valid English Name".to_string(),
            description: Some("Valid English description".to_string()),
            icon_url: String::new(),
            icon_gray_url: None,
            is_unlocked: false,
            unlock_time: None,
            rarity_percentage: 0.0,
            is_secret: false,
        }];
        let mut localized = std::collections::HashMap::new();
        localized.insert("VALID".to_string(), (String::new(), None));

        apply_localized_achievement_names(&mut achievements, &localized);

        assert_eq!(achievements[0].display_name, "Valid English Name");
        assert_eq!(
            achievements[0].description.as_deref(),
            Some("Valid English description")
        );
    }

    #[test]
    fn russian_news_filter_checks_title_and_contents() {
        let russian_body = serde_json::json!({
            "title": "English title",
            "contents": "Русское описание обновления"
        });
        let english = serde_json::json!({
            "title": "English title",
            "contents": "English description"
        });

        assert!(is_russian_news(&russian_body));
        assert!(!is_russian_news(&english));
    }

    #[test]
    fn localized_title_accepts_simplified_chinese_name() {
        let data = serde_json::json!({ "name": " 艾尔登法环 " });
        assert_eq!(
            localized_title(&data, "schinese"),
            Some("艾尔登法环".to_string())
        );
    }

    #[test]
    fn localized_title_ignores_english_response_with_han_name() {
        let data = serde_json::json!({ "name": "艾尔登法环" });
        assert_eq!(localized_title(&data, "english"), None);
    }

    #[test]
    fn localized_title_ignores_non_chinese_name() {
        let data = serde_json::json!({ "name": "Dota 2" });
        assert_eq!(localized_title(&data, "schinese"), None);
    }

    #[test]
    fn apply_metadata_updates_localized_title() {
        let mut game = Game::default();
        game.title = "ELDEN RING".to_string();
        let meta = PartialSteamMetadata {
            title: Some("艾尔登法环".to_string()),
            ..Default::default()
        };

        SteamMetadataFetcher::apply_metadata(&mut game, meta);

        assert_eq!(game.title, "艾尔登法环");
    }

    #[test]
    fn apply_metadata_preserves_title_without_localized_name() {
        let mut game = Game::default();
        game.title = "Dota 2".to_string();
        let meta = PartialSteamMetadata::default();

        SteamMetadataFetcher::apply_metadata(&mut game, meta);

        assert_eq!(game.title, "Dota 2");
    }

    #[tokio::test]
    async fn fetch_app_details_uses_simplified_chinese() {
        let body = serde_json::json!({
            "570": {
                "success": true,
                "data": { "about_the_game": "这是中文游戏简介" }
            }
        })
        .to_string();
        let (base_url, server) = spawn_app_details_server(vec![(200, body)]);

        let (data, language) = fetch_app_details("570", &base_url).await.unwrap();

        assert_eq!(data["about_the_game"], "这是中文游戏简介");
        assert_eq!(language, "schinese");
        let requests = server.join().unwrap();
        assert_eq!(requests.len(), 1);
        assert!(requests[0].contains("appids=570&l=schinese"));
    }

    #[tokio::test]
    async fn fetch_app_details_falls_back_to_english() {
        let english_body = serde_json::json!({
            "570": {
                "success": true,
                "data": { "about_the_game": "English game description" }
            }
        })
        .to_string();
        let (base_url, server) =
            spawn_app_details_server(vec![(500, "{}".to_string()), (200, english_body)]);

        let (data, language) = fetch_app_details("570", &base_url).await.unwrap();

        assert_eq!(data["about_the_game"], "English game description");
        assert_eq!(language, "english");
        let requests = server.join().unwrap();
        assert_eq!(requests.len(), 2);
        assert!(requests[0].contains("appids=570&l=schinese"));
        assert!(requests[1].contains("appids=570&l=english"));
    }

    #[test]
    fn test_extract_tag_value() {
        let sample = r#"<name><![CDATA[First Steps]]></name><apiname>001</apiname><description><![CDATA[Complete the Prologue.]]></description>"#;
        assert_eq!(extract_tag_value(sample, "name"), Some("First Steps".to_string()));
        assert_eq!(extract_tag_value(sample, "apiname"), Some("001".to_string()));
        assert_eq!(extract_tag_value(sample, "description"), Some("Complete the Prologue.".to_string()));
    }

    #[test]
    fn test_achievement_regex_parsing() {
        let sample_xml = r#"
        <achievements>
            <achievement closed="1">
                <iconClosed><![CDATA[https://closed.jpg]]></iconClosed>
                <iconOpen><![CDATA[https://open.jpg]]></iconOpen>
                <name><![CDATA[First Steps]]></name>
                <apiname><![CDATA[001]]></apiname>
                <description><![CDATA[Complete the Prologue.]]></description>
                <unlockTimestamp>1791127975</unlockTimestamp>
            </achievement>
            <achievement closed="0">
                <iconClosed><![CDATA[https://closed2.jpg]]></iconClosed>
                <iconOpen><![CDATA[https://open2.jpg]]></iconOpen>
                <name><![CDATA[Master]]></name>
                <apiname><![CDATA[002]]></apiname>
            </achievement>
        </achievements>
        "#;

        let ach_re = regex::Regex::new(r#"(?s)<achievement(?:\s+(?P<attrs>[^>]*))?>(?P<content>.*?)</achievement>"#).unwrap();
        let matches: Vec<_> = ach_re.captures_iter(sample_xml).collect();
        assert_eq!(matches.len(), 2);

        let m1 = &matches[0];
        let attrs1 = m1.name("attrs").map(|m| m.as_str()).unwrap_or("");
        assert!(attrs1.contains(r#"closed="1""#));
        let content1 = m1.name("content").map(|m| m.as_str()).unwrap_or("");
        assert_eq!(extract_tag_value(content1, "name"), Some("First Steps".to_string()));
    }

    #[test]
    fn parse_chinese_date_handles_year_month_day() {
        let ts = parse_chinese_date("2025 年 12 月 28 日");
        assert!(ts > 0);
    }

    #[test]
    fn parse_chinese_date_handles_month_day_without_year() {
        let ts = parse_chinese_date("11 月 27 日");
        assert!(ts > 0);
    }

    #[test]
    fn parse_chinese_date_returns_zero_for_unparseable() {
        assert_eq!(parse_chinese_date("not a date"), 0);
    }

    #[test]
    fn strip_html_tags_preserves_paragraph_breaks() {
        let html = "<p>第一段</p><p>第二段</p>";
        assert_eq!(strip_html_tags(html), "第一段\n第二段");
    }
}
