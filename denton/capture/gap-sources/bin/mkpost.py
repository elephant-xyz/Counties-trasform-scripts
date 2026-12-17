# Builds an S3 SigV4 presigned-POST form (prefix-limited) from env creds; prints JSON {url, fields}.
import base64, datetime, hashlib, hmac, json, os
ak, sk, tok = os.environ["AWS_ACCESS_KEY_ID"], os.environ["AWS_SECRET_ACCESS_KEY"], os.environ.get("AWS_SESSION_TOKEN")
region, bucket, prefix = "us-east-1", "elephant-oracle-dallas-transfer-008402584743", "denton-gap-harvest/"
now = datetime.datetime.utcnow(); d, ts = now.strftime("%Y%m%d"), now.strftime("%Y%m%dT%H%M%SZ")
cred = f"{ak}/{d}/{region}/s3/aws4_request"
exp = (now + datetime.timedelta(hours=int(os.environ.get("HOURS", "12")))).strftime("%Y-%m-%dT%H:%M:%SZ")
cond = [{"bucket": bucket}, ["starts-with", "$key", prefix], ["content-length-range", 1, 60000000],
        {"x-amz-algorithm": "AWS4-HMAC-SHA256"}, {"x-amz-credential": cred}, {"x-amz-date": ts}]
if tok: cond.append({"x-amz-security-token": tok})
pol = base64.b64encode(json.dumps({"expiration": exp, "conditions": cond}).encode()).decode()
k = ("AWS4" + sk).encode()
for m in (d, region, "s3", "aws4_request"): k = hmac.new(k, m.encode(), hashlib.sha256).digest()
f = {"x-amz-algorithm": "AWS4-HMAC-SHA256", "x-amz-credential": cred, "x-amz-date": ts, "policy": pol,
     "x-amz-signature": hmac.new(k, pol.encode(), hashlib.sha256).hexdigest()}
if tok: f["x-amz-security-token"] = tok
print(json.dumps({"url": f"https://{bucket}.s3.amazonaws.com/", "prefix": prefix, "expires": exp, "fields": f}))
