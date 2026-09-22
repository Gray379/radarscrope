import io, json, urllib.request
import pyarrow.parquet as pq

URL = 'https://hf-mirror.com/datasets/lmarena-ai/leaderboard-dataset/resolve/main/text/latest-00000-of-00001.parquet'
data = urllib.request.urlopen(URL, timeout=60).read()
t = pq.read_table(io.BytesIO(data))
print('pyarrow 行数:', t.num_rows)
print('列:', ','.join(t.column_names))
cols = ['model_name', 'organization', 'rating', 'vote_count', 'rank', 'category', 'leaderboard_publish_date']
d = [r for i, r in enumerate(t.select(cols).to_pylist())]
dates = sorted({str(r['leaderboard_publish_date']) for r in d})
print('发布日期数:', len(dates), '| 最新:', dates[-1])
overall = [r for r in d if r['category'] == 'overall' and str(r['leaderboard_publish_date']) == dates[-1]]
print('最新 overall 行数:', len(overall))
top = sorted(overall, key=lambda r: -r['rating'])[:5]
for r in top:
    print('  ', r['model_name'], round(r['rating'], 2), 'votes=', r['vote_count'], 'rank=', r['rank'], 'org=', r['organization'])
print('rating 范围:', round(min(r['rating'] for r in overall), 1), '-', round(max(r['rating'] for r in overall), 1))
ref = {r['model_name']: round(r['rating'], 4) for r in overall}
with open('tools/_parquet_truth.json', 'w', encoding='utf-8') as f:
    json.dump({'date': dates[-1], 'count': len(overall), 'ratings': ref}, f, ensure_ascii=False)
print('真值已写入 tools/_parquet_truth.json')
