from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import JSONResponse
import uvicorn
import os
import shutil

from src.evaluation import evaluate_pronunciation

app = FastAPI()

# 一時的なアップロードディレクトリ
UPLOAD_DIR = "/tmp/pronunciation_uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

@app.post("/api/evaluate_pronunciation")
async def evaluate_pronunciation_endpoint(
    audio_file: UploadFile = File(...),
    expected_text: str = Form(...)
):
    """
    ユーザーの発音音声を受け取り、評価結果を返すAPIエンドポイント。
    """
    if not audio_file.content_type.startswith("audio/"):
        raise HTTPException(status_code=400, detail="音声ファイルをアップロードしてください。")

    # 一時ファイルとして音声を保存
    temp_audio_path = os.path.join(UPLOAD_DIR, f"{audio_file.filename}")
    try:
        with open(temp_audio_path, "wb") as buffer:
            shutil.copyfileobj(audio_file.file, buffer)

        # 評価ロジックの呼び出し
        result = await evaluate_pronunciation(temp_audio_path, expected_text)
        
        return JSONResponse(content=result)

    except ValueError as ve:
        print(f"Validation Error during evaluation: {ve}")
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        # 詳細なエラーロギング
        print(f"Error during pronunciation evaluation: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"評価処理中にエラーが発生しました: {str(e)}")
    finally:
        # 一時ファイルを削除
        if os.path.exists(temp_audio_path):
            os.remove(temp_audio_path)
        await audio_file.close()

if __name__ == "__main__":
    # 開発用にUvicornサーバーを起動
    uvicorn.run(app, host="0.0.0.0", port=8008)

