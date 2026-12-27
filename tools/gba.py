"""GlobalBuildingAtlas LoD1 bina yüksekliklerinden bölgeyi indirir (gba.parquet)."""
import os,pyarrow.fs as fs,pyarrow.parquet as pq,pyarrow.compute as pc
from urllib.parse import urlparse
p=urlparse(os.environ['HTTPS_PROXY'])
s3=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options={'scheme':'http','host':p.hostname,'port':p.port},tls_ca_file_path=os.path.expanduser('~/.ccr/ca-bundle.crt'))
f=pq.ParquetFile(s3.open_input_file('us-west-2.opendata.source.coop/tge-labs/globalbuildingatlas-lod1/e025_n45_e030_n40.parquet'))
print(f.metadata.num_row_groups,f.metadata.num_rows,f.schema_arrow)
m=f.metadata;B=(29.003,41.195,29.033,41.218)
c={m.row_group(0).column(i).path_in_schema:i for i in range(m.num_columns)};print(c)
if 'bbox.xmin' in c:
    g=[]
    for i in range(m.num_row_groups):
        r=m.row_group(i);s=lambda k:r.column(c['bbox.'+k]).statistics
        if s('xmin') and s('xmin').min<B[2] and s('xmax').max>B[0] and s('ymin').min<B[3] and s('ymax').max>B[1]: g.append(i)
    print('gruplar',g[:20],len(g))
    if len(g)<12:
        t=f.read_row_groups(g);b=t['bbox'].combine_chunks()
        k=pc.and_(pc.and_(pc.less(b.field('xmin'),B[2]),pc.greater(b.field('xmax'),B[0])),pc.and_(pc.less(b.field('ymin'),B[3]),pc.greater(b.field('ymax'),B[1])))
        t=t.filter(k);print(t.num_rows);pq.write_table(t,'gba.parquet');print(t.slice(0,2).to_pylist().__repr__()[:900])
