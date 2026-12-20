import sys, os, json, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc
from urllib.parse import urlparse
typ, theme, out = sys.argv[1], sys.argv[2], sys.argv[3]
W,S,E,N = map(float, sys.argv[4].split(','))
p = urlparse(os.environ['HTTPS_PROXY'])
s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', proxy_options={'scheme':'http','host':p.hostname,'port':p.port}, tls_ca_file_path=os.path.expanduser('~/.ccr/ca-bundle.crt'))
d = ds.dataset(f'overturemaps-us-west-2/release/2026-12-16.0/theme={theme}/type={typ}/', filesystem=s3, format='parquet')
f = (pc.field('bbox','xmin') < E) & (pc.field('bbox','xmax') > W) & (pc.field('bbox','ymin') < N) & (pc.field('bbox','ymax') > S)
cols = [c for c in d.schema.names]
t = d.to_table(filter=f, columns=cols)
import pyarrow.parquet as pq
pq.write_table(t, out)
print(t.num_rows, cols)
