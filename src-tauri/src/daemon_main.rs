#[tokio::main]
async fn main() {
    aionite_lib::daemon::run_daemon().await;
}
