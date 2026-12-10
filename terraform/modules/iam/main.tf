locals {
  workers = [
    "orchestrator",
    "weather-worker",
    "nwac-worker",
    "snotel-worker",
    "satellite-worker",
  ]

  refresh_topics = [
    "weather-refresh",
    "nwac-refresh",
    "snotel-refresh",
    "satellite-refresh",
  ]

  worker_buckets = {
    "weather-worker"   = var.weather_bucket
    "satellite-worker" = var.satellite_bucket
  }

  web_readonly_buckets = {
    weather   = var.weather_bucket
    satellite = var.satellite_bucket
    terrain   = var.terrain_bucket
  }
}

resource "google_service_account" "workers" {
  for_each     = toset(local.workers)
  account_id   = each.value
  display_name = each.value
}

# Firestore access for worker SAs.
resource "google_project_iam_member" "datastore" {
  for_each = google_service_account.workers
  project  = var.project_id
  role     = "roles/datastore.user"
  member   = "serviceAccount:${each.value.email}"
}

# Per-bucket GCS access strictly scoped to the data bucket each worker writes to
# (grants zero access to tfstate, function-source, or unrelated data buckets).
resource "google_storage_bucket_iam_member" "worker_storage" {
  for_each = local.worker_buckets
  bucket   = each.value
  role     = "roles/storage.objectUser"
  member   = "serviceAccount:${google_service_account.workers[each.key].email}"
}

# Per-topic Pub/Sub publish access: only the orchestrator fans out to refresh topics.
resource "google_pubsub_topic_iam_member" "orchestrator_pubsub_pub" {
  for_each = toset(local.refresh_topics)
  project  = var.project_id
  topic    = var.topic_ids[each.value]
  role     = "roles/pubsub.publisher"
  member   = "serviceAccount:${google_service_account.workers["orchestrator"].email}"
}

# Gen2 Eventarc Pub/Sub triggers invoke the function's Cloud Run service as the
# worker SA; it needs run.invoker (to invoke the service) + eventarc.eventReceiver.
resource "google_project_iam_member" "run_invoker" {
  for_each = google_service_account.workers
  project  = var.project_id
  role     = "roles/run.invoker"
  member   = "serviceAccount:${each.value.email}"
}

resource "google_project_iam_member" "event_receiver" {
  for_each = google_service_account.workers
  project  = var.project_id
  role     = "roles/eventarc.eventReceiver"
  member   = "serviceAccount:${each.value.email}"
}

# Cloud Run web runtime SA (least privilege; replaces reliance on the default editor SA).
resource "google_service_account" "web" {
  account_id   = "web-runtime"
  display_name = "web (Cloud Run)"
}

resource "google_project_iam_member" "web_datastore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.web.email}"
}

# Web reads weather, satellite, and terrain data buckets (no access to tfstate or function-source).
resource "google_storage_bucket_iam_member" "web_storage_viewer" {
  for_each = local.web_readonly_buckets
  bucket   = each.value
  role     = "roles/storage.objectViewer"
  member   = "serviceAccount:${google_service_account.web.email}"
}

# Web reads and writes the geo read-through cache bucket only.
resource "google_storage_bucket_iam_member" "web_storage_geo" {
  bucket = var.geo_bucket
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.web.email}"
}

# Web publishes to the four refresh topics for the authenticated admin trigger endpoint.
resource "google_pubsub_topic_iam_member" "web_pubsub_pub" {
  for_each = toset(local.refresh_topics)
  project  = var.project_id
  topic    = var.topic_ids[each.value]
  role     = "roles/pubsub.publisher"
  member   = "serviceAccount:${google_service_account.web.email}"
}
