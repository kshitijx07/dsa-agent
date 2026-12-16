variable "project_id" {
  type    = string
  default = "concise-forge-517712-n9"
}

variable "region" {
  type    = string
  default = "asia-south1"
}

variable "image" {
  description = "Container image for the API and jobs, e.g. asia-south1-docker.pkg.dev/<project>/dsa-agent/app:<git sha>"
  type        = string
}

variable "db_tier" {
  description = "Cloud SQL machine tier (db-f1-micro is the cheapest shared-core tier)"
  type        = string
  default     = "db-f1-micro"
}

variable "max_instances" {
  type    = number
  default = 3
}

variable "gemini_api_key" {
  description = "Comma-separated Gemini API keys, rotated by the app. Pass with TF_VAR_gemini_api_key (e.g. from ../.env), never in a committed file."
  type        = string
  default     = ""
  sensitive   = true
}

variable "use_vertex_ai" {
  description = "Call Gemini through Vertex AI with the Cloud Run service account (no API key)"
  type        = bool
  default     = false
}

variable "vertex_location" {
  description = "Vertex AI location. Gemini 3 preview models are served only from 'global'."
  type        = string
  default     = "global"
}

variable "llm_model" {
  description = "Primary Gemini model"
  type        = string
  default     = "gemini-2.5-flash"
}

variable "llm_fallback_model" {
  description = "Model tried on alternate retries"
  type        = string
  default     = "gemini-3-flash-preview"
}

variable "vertex_embedding_location" {
  description = "Vertex AI location for embeddings"
  type        = string
  default     = "asia-south1"
}

variable "embedding_model" {
  description = "Embedding model (768 dims). With use_vertex_ai = true use text-embedding-005: this project's billing account is refused gemini-embedding-001 on Vertex."
  type        = string
  default     = "gemini-embedding-001"
}

variable "llm_max_retries" {
  description = "Attempts per model call; each attempt goes to the next free key, so >= the number of keys"
  type        = number
  default     = 4
}
