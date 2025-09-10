from pydub import AudioSegment

# pydubにffmpegのパスを明示的に設定
AudioSegment.converter = "/opt/homebrew/bin/ffmpeg"

import parselmouth
from parselmouth.praat import call
import numpy as np
import os
from typing import Dict, List, Any, Tuple

async def convert_audio_to_wav(audio_path: str) -> str:
    """
    任意の音声ファイルをPraatが扱える16kHzのWAV形式に変換する。
    """
    try:
        audio = AudioSegment.from_file(audio_path)
        
        # モノラルに変換
        audio = audio.set_channels(1)
        # サンプルレートを16kHzに変換
        audio = audio.set_frame_rate(16000)
        
        # 新しいファイルパスを生成
        base, _ = os.path.splitext(audio_path)
        new_path = f"{base}_converted.wav"
        
        # WAVファイルとしてエクスポート
        audio.export(new_path, format="wav")
        return new_path
    except Exception as e:
        print(f"音声変換エラー: {e}")
        raise ValueError(f"音声ファイルの変換に失敗しました: {e}")

def get_audio_duration(audio_path: str) -> float:
    """音声ファイルの長さを秒単位で取得する。"""
    try:
        sound = parselmouth.Sound(audio_path)
        return sound.get_duration()
    except Exception:
        # Pydubをフォールバックとして使用
        try:
            audio = AudioSegment.from_file(audio_path)
            return len(audio) / 1000.0
        except Exception:
            return 0.0

async def analyze_phonetic_errors(
    audio_path: str, 
    expected_text: str, 
    words: List[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    """
    Praatを使用して音響特徴を抽出し、日本語訛りや不自然な発音を検出する。
    """
    if not words:
        return [{"word": expected_text, "score": 0, "problem": "音声認識結果が空です。"}]

    try:
        sound = parselmouth.Sound(audio_path)
    except Exception as e:
         return [{"word": expected_text, "score": 0, "problem": f"音声ファイルの読み込みに失敗しました: {e}"}]

    issues = []
    expected_words = expected_text.lower().split()

    for i, word_info in enumerate(words):
        word_text = word_info["word"].lower().strip(".,!?")
        start_time = word_info["start_time"]
        end_time = word_info["end_time"]
        
        # 単語の音声セグメントを抽出
        word_segment = sound.extract_part(from_time=start_time, to_time=end_time)
        
        # --- ここに詳細な音響分析ロジックを追加 ---
        # 1. フォルマント分析 (母音の明瞭さ)
        formants = analyze_vowel_clarity(word_segment)
        
        # 2. ピッチ分析 (イントネーションの自然さ)
        pitch_naturalness = analyze_pitch_naturalness(word_segment)
        
        # 3. /r/ と /l/ の識別
        rl_score = analyze_r_l_distinction(word_segment, word_text)

        # 仮のスコアリングと問題検出ロジック
        score = 100
        problems = []
        if formants.get("clarity_score", 1) < 0.6:
            score -= 20
            problems.append(f"母音が不明瞭です (F1/F2: {formants.get('f1_mean', 0):.0f}/{formants.get('f2_mean', 0):.0f})")
        if pitch_naturalness < 0.5:
            score -= 15
            problems.append("イントネーションが不自然です。")
        if "r" in word_text or "l" in word_text:
            if rl_score < 0.5:
                score -= 25
                problems.append("RとLの発音が曖昧です。")
        
        if problems:
            issues.append({
                "word": word_text,
                "expected_word": expected_words[i] if i < len(expected_words) else "",
                "score": max(0, score),
                "problem": ". ".join(problems)
            })

    return issues

def analyze_vowel_clarity(segment: parselmouth.Sound) -> Dict:
    """フォルマントを分析して母音の明瞭さを評価する。"""
    try:
        formant = segment.to_formant_burg(time_step=0.01)
        f1_mean = call(formant, "Get mean", 1, 0, 0, "hertz")
        f2_mean = call(formant, "Get mean", 2, 0, 0, "hertz")
        
        # F1とF2の距離が母音の明瞭さに関連すると仮定
        clarity_score = np.clip((f2_mean - f1_mean) / 1000, 0, 1) if f1_mean and f2_mean else 0
        
        return {"f1_mean": f1_mean, "f2_mean": f2_mean, "clarity_score": clarity_score}
    except Exception:
        return {"f1_mean": 0, "f2_mean": 0, "clarity_score": 0.5}

def analyze_pitch_naturalness(segment: parselmouth.Sound) -> float:
    """ピッチの変動を分析してイントネーションの自然さを評価する。"""
    try:
        pitch = segment.to_pitch()
        std_dev = call(pitch, "Get standard deviation", 0, 0, "hertz")
        return np.clip(std_dev / 50, 0, 1) # 標準偏差が50Hz程度で自然と仮定
    except Exception:
        return 0.5

def analyze_r_l_distinction(segment: parselmouth.Sound, word: str) -> float:
    """F3フォルマントを分析してRとLの区別を評価する。"""
    try:
        # RはF3が低い傾向、Lは高い傾向にある
        formant = segment.to_formant_burg()
        f3_mean = call(formant, "Get mean", 3, 0, 0, "hertz")
        
        if "r" in word:
            # Rの場合、F3が低い(例: < 2000Hz)ほど良い
            return np.clip(1 - (f3_mean - 1500) / 1000, 0, 1) if f3_mean else 0.5
        elif "l" in word:
            # Lの場合、F3が高い(例: > 2500Hz)ほど良い
            return np.clip((f3_mean - 2200) / 1000, 0, 1) if f3_mean else 0.5
        return 0.7 # R/Lを含まない単語
    except Exception:
        return 0.5

