import jiwer
import textdistance
from typing import Dict

def analyze_text_similarity(transcript: str, expected_text: str, duration: float) -> Dict:
    """
    文字起こし結果と期待テキストを比較し、類似度とWPMを計算する。
    """
    # 前処理: 小文字化と句読点除去
    transformation = jiwer.Compose([
        jiwer.ToLowerCase(),
        jiwer.RemovePunctuation(),
        jiwer.RemoveMultipleSpaces(),
        jiwer.Strip(),
    ])
    
    transcript_processed = transformation(transcript)
    expected_text_processed = transformation(expected_text)

    # 1. Word Error Rate (WER) の計算
    error_metrics = jiwer.compute_measures(expected_text_processed, transcript_processed)
    wer = error_metrics['wer']

    # 2. Levenshtein 距離に基づく類似度
    lev_distance = textdistance.levenshtein.normalized_similarity(
        expected_text_processed, transcript_processed
    )

    # 3. Words Per Minute (WPM) の計算
    word_count = len(transcript_processed.split())
    wpm = (word_count / duration) * 60 if duration > 0 else 0

    # 類似度スコア (WERが低いほど、Levenshteinが高いほど良い)
    # WERは0-1の範囲なので、(1-WER)で類似度とする
    similarity = (1 - wer) * 0.7 + lev_distance * 0.3
    
    return {
        "wer": wer,
        "levenshtein_similarity": lev_distance,
        "similarity": max(0, min(1, similarity)), # 0-1の範囲にクリップ
        "wpm": round(wpm, 2)
    }

