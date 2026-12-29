//! Serves dist/ and the two /api/ endpoints, as Vercel does. Run from the project root.
use std::{collections::HashMap, sync::Arc, time::{Duration, Instant}};
use axum::{body::Bytes, extract::{Query, Request, State}, http::{header, HeaderName, HeaderValue, StatusCode}, middleware::{self, Next}, response::{IntoResponse, Response}, routing::get, Router};
use moka::{future::Cache, Expiry};
use tower_http::{compression::{predicate::{NotForContentType, Predicate}, CompressionLayer, DefaultPredicate}, services::ServeDir};

const FEEDS: [&str; 2] = ["https://rt.gtfs.baguette.pirnet.si/gtfs-rt/cp/trip_updates.pb", "https://cp-gtfsrt.jdcp.workers.dev/trip-updates/pb"];

/// An upstream answer (None: it failed) and how long to keep it.
type Kept = (Option<Bytes>, u64);
struct Ttl;
impl Expiry<String, Kept> for Ttl {
    fn expire_after_create(&self, _: &String, v: &Kept, _: Instant) -> Option<Duration> { Some(Duration::from_secs(v.1)) }
}

#[derive(Clone)]
struct App { http: reqwest::Client, cache: Cache<String, Kept> }

/// Fetches through the cache; simultaneous requests for one URL share a single fetch.
async fn fetch(app: &App, url: String, agent: &'static str, json: bool, ok: u64, bad: u64) -> Kept {
    let http = app.http.clone();
    app.cache.get_with(url.clone(), async move {
        let got = async {
            let res = http.get(&url).header(header::USER_AGENT, agent).send().await?.error_for_status()?;
            res.bytes().await
        }.await;
        match got {
            Ok(b) if !json || serde_json::from_slice::<serde_json::Value>(&b).is_ok() => (Some(b), ok),
            Ok(_) => { eprintln!("{url}: not JSON"); (None, bad) }
            Err(e) => { eprintln!("{e}"); (None, bad) }
        }
    }).await
}

fn answer((body, ttl): Kept, kind: &'static str, stale: bool) -> Response {
    let mut cache = format!("public, max-age=0, s-maxage={ttl}");
    match body {
        Some(b) => {
            if stale { cache += &format!(", stale-while-revalidate={ttl}"); }
            ([(header::CONTENT_TYPE, kind.to_string()), (header::CACHE_CONTROL, cache)], b).into_response()
        }
        None => (StatusCode::BAD_GATEWAY, [(header::CONTENT_TYPE, "application/json".to_string()), (header::CACHE_CONTROL, cache)], r#"{"error":"not available right now"}"#).into_response(),
    }
}

async fn arrivals(State(app): State<App>, Query(q): Query<HashMap<String, String>>) -> Response {
    let stop = q.get("stop").map(String::as_str).unwrap_or("");
    if !(2..=8).contains(&stop.len()) || !stop.bytes().all(|c| c.is_ascii_alphanumeric()) {
        return (StatusCode::BAD_REQUEST, [(header::CONTENT_TYPE, "application/json")], r#"{"error":"unknown stop"}"#).into_response();
    }
    let url = format!("https://stcp.pt/api/stops/{stop}/realtime");
    answer(fetch(&app, url, "Mozilla/5.0 (metro-map/0.1)", true, 10, 10).await, "application/json", true)
}

async fn trains(State(app): State<App>, Query(q): Query<HashMap<String, String>>) -> Response {
    let url = FEEDS[usize::from(q.get("backup").is_some_and(|v| v == "1"))].to_string();
    answer(fetch(&app, url, "metro-map/0.1", false, 30, 15).await, "application/x-protobuf", true)
}

async fn headers(State(all): State<Arc<Vec<(HeaderName, HeaderValue)>>>, req: Request, next: Next) -> Response {
    let asset = req.uri().path().starts_with("/assets/");
    let mut res = next.run(req).await;
    for (k, v) in all.iter() { res.headers_mut().insert(k.clone(), v.clone()); }
    if asset && res.status().is_success() {
        res.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("public, max-age=31536000, immutable"));
    }
    res
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // vercel.json stays the one place where the security headers are written.
    let config: serde_json::Value = serde_json::from_slice(&std::fs::read("vercel.json")?)?;
    let mut all = Vec::new();
    for h in config["headers"][0]["headers"].as_array().ok_or("no headers in vercel.json")? {
        all.push((h["key"].as_str().ok_or("bad key")?.parse::<HeaderName>()?, h["value"].as_str().ok_or("bad value")?.parse::<HeaderValue>()?));
    }
    let app = App {
        http: reqwest::Client::builder().timeout(Duration::from_secs(8)).build()?,
        cache: Cache::builder().max_capacity(4000).expire_after(Ttl).build(),
    };
    let router = Router::new()
        .route("/api/arrivals", get(arrivals))
        .route("/api/trains", get(trains))
        .fallback_service(ServeDir::new("dist"))
        .with_state(app)
        .layer(CompressionLayer::new().compress_when(DefaultPredicate::new().and(NotForContentType::const_new("application/gzip"))))
        .layer(middleware::from_fn_with_state(Arc::new(all), headers));
    let port = std::env::var("PORT").unwrap_or_else(|_| "5190".into());
    let listener = tokio::net::TcpListener::bind(format!("127.0.0.1:{port}")).await?;
    println!("http://localhost:{port}");
    axum::serve(listener, router).await?;
    Ok(())
}
