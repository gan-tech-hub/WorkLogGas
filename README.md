# 📊 Worklog Automation

Google Apps Script を使った業務ログ自動化ツール

## 機能
- Supabaseからログ取得
- OpenAIで内容を整形
- スプレッドシート出力
- 日報生成
- メール送信
- カテゴリ分析

## セットアップ
1. スクリプトプロパティに以下を設定
- SUPABASE_URL
- API_KEY
- OPENAI_API_KEY
- SPREADSHEET_ID
- EMAIL_ADDRESS

2. トリガー設定

## 注意
APIキーはコードに直接書かないでください