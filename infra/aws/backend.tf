# State lives in S3, in the bucket infra/bootstrap creates: versioned,
# encrypted, and with all public access blocked. Terraform's own S3 lock file
# (use_lockfile) serialises applies; the DynamoDB lock table is deprecated, so
# there is none. HCP Terraform was not used because it would add an outside
# service and a long-lived API token to keep secret.
#
# The bucket is named blindfold-chess-tfstate-<AWS account ID> and is passed at
# init time rather than written here, because this repository is public:
#
#   terraform init -backend-config="bucket=blindfold-chess-tfstate-<account ID>"
#
# CI builds the name from the AWS_ACCOUNT_ID secret.
terraform {
  backend "s3" {
    key          = "aws/terraform.tfstate"
    region       = "us-east-1"
    use_lockfile = true
    encrypt      = true
  }
}
