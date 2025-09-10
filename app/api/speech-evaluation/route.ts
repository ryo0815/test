import { NextRequest, NextResponse } from 'next/server';

// 新しいPython FastAPIサーバーのエンドポイント
const PYTHON_API_ENDPOINT = process.env.PYTHON_API_ENDPOINT || 'http://127.0.0.1:8008/api/evaluate_pronunciation';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const audioFile = formData.get('audio') as File;
    const referenceText = formData.get('referenceText') as string;

    if (!audioFile || !referenceText) {
      return NextResponse.json({ error: '音声ファイルまたは参照テキストが提供されていません' }, { status: 400 });
    }
    
    // Python APIに転送するための新しいFormDataを作成
    const pythonApiFormData = new FormData();
    pythonApiFormData.append('audio_file', audioFile, audioFile.name);
    pythonApiFormData.append('expected_text', referenceText);

    // Python APIにリクエストを送信
    const response = await fetch(PYTHON_API_ENDPOINT, {
      method: 'POST',
      body: pythonApiFormData,
    });

    // Python APIからのレスポンスを確認
    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`Python API Error Response (Status: ${response.status}):`, errorBody);
      return NextResponse.json(
        { error: '評価サーバーでエラーが発生しました。', details: errorBody },
        { status: response.status }
      );
    }

    const result = await response.json();
    
    // フロントエンドに結果を返す
    return NextResponse.json(result);

  } catch (error) {
    console.error('Next.js API Error:', error);
    
    const errorMessage = error instanceof Error ? error.message : '不明なエラーが発生しました。';
    
    // ネットワークエラーなどを考慮
    if (errorMessage.includes('ECONNREFUSED')) {
        return NextResponse.json(
            { error: '評価サーバーに接続できません。サーバーが起動しているか確認してください。' },
            { status: 503 } // Service Unavailable
        );
    }

    return NextResponse.json(
      { error: 'リクエストの処理中に予期せぬエラーが発生しました。', details: errorMessage },
      { status: 500 }
    );
  }
}
