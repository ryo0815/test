import asyncio
from typing import Dict, Any

from .audio_processing import convert_audio_to_wav, get_audio_duration
from .text_analysis import analyze_text_similarity, analyze_phonetic_errors
from .speech_recognition import transcribe_google_speech

async def evaluate_pronunciation(audio_path: str, expected_text: str) -> Dict[str, Any]:
    """
    発音評価のメインロジック。
    音声処理、文字起こし、テキスト分析、音響分析を統合する。
    """
    # 1. 音声ファイルを適切な形式に変換
    converted_audio_path = await convert_audio_to_wav(audio_path)
    
    # 2. Google Cloud Speech-to-Textで文字起こし
    transcript_data = await transcribe_google_speech(converted_audio_path, expected_text)
    transcript = transcript_data.get("transcript", "")
    words_with_timing = transcript_data.get("words", [])

    # 3. テキストベースの評価 (WPM, 類似度)
    duration = get_audio_duration(converted_audio_path)
    text_analysis_result = analyze_text_similarity(transcript, expected_text, duration)

    # 4. 音響・音素レベルの評価
    phonetic_issues = await analyze_phonetic_errors(
        converted_audio_path, 
        expected_text, 
        words_with_timing
    )

    # 5. 総合スコアの計算
    overall_score = calculate_overall_score(
        text_analysis_result,
        phonetic_issues
    )

    return {
        "overall_score": overall_score,
        "transcript": transcript,
        "expected_text": expected_text,
        "wpm": text_analysis_result.get("wpm"),
        "similarity_score": text_analysis_result.get("similarity"),
        "issues": phonetic_issues,
    }

def calculate_overall_score(text_result: Dict, phonetic_issues: list) -> int:
    """
    各分析結果を統合して総合スコアを算出する。
    """
    # テキスト類似度をベーススコアとする (80%の重み)
    base_score = text_result.get("similarity", 0) * 80

    # 音素レベルの問題数に応じて減点 (20%の重み)
    # 問題1つにつき5点減点
    penalty = len(phonetic_issues) * 5
    phonetic_score = max(0, 20 - penalty)

    final_score = int(base_score + phonetic_score)
    
    return max(0, min(100, final_score))

