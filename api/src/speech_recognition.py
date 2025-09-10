from google.cloud import speech
import os
from typing import Dict, Any

async def transcribe_google_speech(audio_path: str, expected_text: str) -> Dict[str, Any]:
    """
    Google Cloud Speech-to-Textを使用して音声ファイルを文字に変換する。
    単語ごとのタイムスタンプ情報も取得する。
    """
    if not os.getenv("GOOGLE_APPLICATION_CREDENTIALS"):
        raise EnvironmentError("環境変数 'GOOGLE_APPLICATION_CREDENTIALS' が設定されていません。")

    client = speech.SpeechAsyncClient()

    with open(audio_path, "rb") as audio_file:
        content = audio_file.read()

    audio = speech.RecognitionAudio(content=content)
    
    # phrase_setを使用して認識精度を向上させる
    # expected_textをヒントとして与える
    phrases = expected_text.split()
    speech_context = speech.SpeechContext(phrases=phrases, boost=15.0)

    config = speech.RecognitionConfig(
        encoding=speech.RecognitionConfig.AudioEncoding.LINEAR16,
        sample_rate_hertz=16000,
        language_code="en-US",
        enable_word_time_offsets=True,
        speech_contexts=[speech_context],
        profanity_filter=False,
        enable_automatic_punctuation=True,
    )

    operation = await client.long_running_recognize(config=config, audio=audio)
    response = await operation.result(timeout=120)

    transcript = ""
    words = []
    
    if response.results:
        best_alternative = response.results[0].alternatives[0]
        transcript = best_alternative.transcript
        
        for word_info in best_alternative.words:
            words.append({
                "word": word_info.word,
                "start_time": word_info.start_time.total_seconds(),
                "end_time": word_info.end_time.total_seconds()
            })

    return {"transcript": transcript, "words": words}
