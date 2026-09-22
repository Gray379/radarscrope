import pyarrow as pa
import pyarrow.parquet as pq

SCHEMA = pa.schema([
    ('model_name', pa.string()),
    ('organization', pa.string()),
    ('license', pa.string()),
    ('rating', pa.float64()),
    ('rating_lower', pa.float64()),
    ('rating_upper', pa.float64()),
    ('variance', pa.float64()),
    ('vote_count', pa.float64()),
    ('rank', pa.float64()),
    ('category', pa.string()),
    ('leaderboard_publish_date', pa.string()),
])

def write(path, rows):
    data = {
        'model_name': [r[0] for r in rows],
        'organization': [r[1] for r in rows],
        'license': ['Proprietary'] * len(rows),
        'rating': [r[2] for r in rows],
        'rating_lower': [r[2] - 5 for r in rows],
        'rating_upper': [r[2] + 5 for r in rows],
        'variance': [1.0] * len(rows),
        'vote_count': [r[3] for r in rows],
        'rank': [r[4] for r in rows],
        'category': [r[5] for r in rows],
        'leaderboard_publish_date': [r[6] for r in rows],
    }
    pq.write_table(pa.table(data, schema=SCHEMA), path, compression='snappy')
    t = pq.read_table(path)
    print(path, t.num_rows, 'rows', t.num_columns, 'cols')

# 文本榜：多分类 + effort 变体 + 旧快照 + 一个"没有基础名的 -max"用于验证不误并
text_rows = [
    ('claude-opus-5-max', 'anthropic', 1504.96, 20706, 2.0, 'overall', '2026-09-13'),
    ('claude-opus-5-high', 'anthropic', 1502.10, 42617, 3.0, 'overall', '2026-09-13'),
    ('claude-opus-5', 'anthropic', 1497.54, 75878, 5.0, 'overall', '2026-09-13'),
    ('gemini-4-pro', 'google', 1460.25, 38900, 7.0, 'overall', '2026-09-13'),
    ('deepseek-v4-flash', 'deepseek', 1388.00, 4000, 15.0, 'overall', '2026-09-13'),
    ('qwen-max', 'alibaba', 1401.11, 8000, 12.0, 'overall', '2026-09-13'),
    ('llama-4-405b', 'meta', 1300.00, 900, 40.0, 'overall', '2026-09-13'),
    ('gpt-5.6-sol', 'openai', 1455.50, 31000, 8.0, 'overall', '2026-08-01'),
    ('claude-opus-5', 'anthropic', 1400.00, 50000, 6.0, 'overall', '2026-08-01'),
    # 分类榜
    ('claude-opus-4-6-high', 'anthropic', 1495.00, 30000, 4.0, 'overall', '2026-09-13'),
    ('claude-opus-4-6-high', 'anthropic', 1535.27, 18766, 1.0, 'coding', '2026-09-13'),
    ('claude-opus-5', 'anthropic', 1502.00, 30000, 2.0, 'coding', '2026-09-13'),
    ('qwen-max', 'alibaba', 1470.50, 5000, 4.0, 'coding', '2026-09-13'),
    ('gemini-4-pro', 'google', 1489.10, 21000, 3.0, 'coding', '2026-09-13'),
    ('claude-opus-5', 'anthropic', 1490.30, 25000, 1.0, 'math', '2026-09-13'),
    ('gemini-4-pro', 'google', 1470.00, 18000, 2.0, 'math', '2026-09-13'),
    ('qwen-max', 'alibaba', 1520.75, 3000, 1.0, 'chinese', '2026-09-13'),
    ('deepseek-v4-flash', 'deepseek', 1500.00, 2500, 2.0, 'chinese', '2026-09-13'),
    ('claude-opus-5', 'anthropic', 1460.00, 12000, 3.0, 'chinese', '2026-09-13'),
    # 未在白名单里的分类（应被过滤，且不计入分类维度）
    ('claude-opus-5', 'anthropic', 1442.00, 4000, 9.0, 'polish', '2026-09-13'),
]

# 视觉榜
vision_rows = [
    ('gemini-4-pro', 'google', 1290.40, 21000, 1.0, 'overall', '2026-09-14'),
    ('claude-opus-5', 'anthropic', 1275.10, 18000, 2.0, 'overall', '2026-09-14'),
    ('qwen3.8-vl-max', 'alibaba', 1268.00, 6000, 3.0, 'overall', '2026-09-14'),
    ('gemini-4-pro', 'google', 1210.00, 9000, 1.0, 'captioning', '2026-09-14'),
    ('qwen3.8-vl-max', 'alibaba', 1250.30, 4000, 1.0, 'ocr', '2026-09-14'),
    ('claude-opus-5', 'anthropic', 1190.00, 7000, 3.0, 'ocr', '2026-09-14'),
    # 同一分类存在更新快照时，应取该分类自己的最新日期
    ('claude-opus-5', 'anthropic', 1230.50, 7500, 2.0, 'ocr', '2026-09-16'),
    ('gemini-4-pro', 'google', 1180.00, 9500, 2.0, 'ocr', '2026-09-16'),
    # 白名单外的视觉分类，应被丢弃
    ('gemini-4-pro', 'google', 1150.00, 5000, 5.0, 'humor', '2026-09-14'),
]

write('tests/fixtures/lmarena.parquet', text_rows)
write('tests/fixtures/lmarena_vision.parquet', vision_rows)
