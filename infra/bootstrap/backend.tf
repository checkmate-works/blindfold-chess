# State is kept in the bucket this root creates, under its own key, so that
# the second root (infra/aws) and the CI roles never need to read or write it.
#
# The bucket name is not written here: it ends in the AWS account ID, and this
# repository is public. Pass it at init time:
#
#   terraform init -backend-config="bucket=blindfold-chess-tfstate-<account ID>"
#
# The very first apply cannot use this backend because the bucket does not
# exist yet; README.md describes applying once with a local backend_override.tf
# and then moving the state here with -migrate-state.
#
# use_lockfile locks with an object next to the state in S3. The DynamoDB
# table lock is deprecated, so no table is created.
terraform {
  backend "s3" {
    key          = "bootstrap/terraform.tfstate"
    region       = "us-east-1"
    use_lockfile = true
    encrypt      = true
  }
}
