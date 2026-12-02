#!/usr/bin/env python3
# Run a command with FILEBASE_* in its environment. Values are read from Secrets Manager at call
# time through the AWS profile in AWS_PROFILE (the CLI refreshes its own SSO token); they are never printed or written to disk.
import json, glob, os, subprocess, sys, configparser
def aws(args):
    r = subprocess.run(['aws'] + args + ['--region', os.environ.get('FILEBASE_SECRET_REGION', 'us-east-2'), '--output', 'json'], capture_output=True, text=True)
    if r.returncode: sys.exit('aws call failed: ' + args[0] + ' ' + args[1] + ': ' + r.stderr.strip()[-200:])
    return json.loads(r.stdout)
sec = lambda n: aws(['secretsmanager', 'get-secret-value', '--secret-id', os.environ['FILEBASE_SECRET_PREFIX'] + n])['SecretString']
run = dict(os.environ, FILEBASE_ACCESS_KEY=sec('filebase-access-key'), FILEBASE_SECRET_KEY=sec('filebase-secret-key'), FILEBASE_BUCKET=os.environ['FILEBASE_BUCKET'])
if '--s3' in sys.argv[1:2]:  # expose the pair as AWS_* for an S3 client against Filebase
    run.update(AWS_ACCESS_KEY_ID=run['FILEBASE_ACCESS_KEY'], AWS_SECRET_ACCESS_KEY=run['FILEBASE_SECRET_KEY'], AWS_DEFAULT_REGION='us-east-1'); run.pop('AWS_SESSION_TOKEN', None); run.pop('AWS_PROFILE', None)
    sys.argv.pop(1)
os.execvpe(sys.argv[1], sys.argv[1:], run)
