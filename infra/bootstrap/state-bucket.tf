# The bucket holding the Terraform state of both roots (bootstrap/ and aws/
# keys). State can contain resource attributes such as the budget's alert
# address, so it is private and encrypted; versioning keeps earlier states
# for recovery from a bad apply or a corrupted write.
resource "aws_s3_bucket" "state" {
  bucket = "blindfold-chess-tfstate-${local.account_id}"

  # Losing the bucket loses the record of every managed resource. Removing it
  # takes deleting this block first, on purpose.
  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket = aws_s3_bucket.state.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
