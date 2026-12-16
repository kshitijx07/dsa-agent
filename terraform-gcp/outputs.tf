output "app_url" {
  value = local.app_origin
}

output "cloud_run_urls" {
  value = google_cloud_run_v2_service.api.urls
}

output "artifact_registry" {
  value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.app.repository_id}"
}

output "cloudsql_connection_name" {
  value = google_sql_database_instance.pg.connection_name
}
