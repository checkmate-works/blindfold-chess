variable "github_repository" {
  description = "The GitHub repository (owner/name) whose Actions workflows may assume the CI roles."
  type        = string
  default     = "checkmate-works/blindfold-chess"
}
