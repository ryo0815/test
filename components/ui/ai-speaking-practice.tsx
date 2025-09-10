"use client"

import { useState, useRef, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Mic, Square, SkipForward } from "lucide-react"

interface AISpeakingPracticeProps {
  targetText: string
  targetMeaning: string | undefined
  onComplete: (score: number) => void
  onIncorrect: () => void
  onNextQuestion: () => void
}

interface AdvancedAnalysisResult {
    success: boolean;
    overallScore?: number;
    katakanaDetection?: {
      detected: boolean;
      confidence: number;
      indicators: string[];
    };
    pitchAnalysis?: any;
    rhythmAnalysis?: any;
    phonemeAnalysis?: any;
    detailedFeedback?: string[];
    error?: string;
}

interface PronunciationResult {
  overallGrade: 'A' | 'B' | 'C' | 'D' | 'E'
  gradeDescription?: string
  pronunciationScore?: number
  recognizedText?: string
  improvements: string[]
  positives: string[]
  feedback: string
  isPass: boolean
  error?: string
  advancedAnalysis?: AdvancedAnalysisResult
}

// デバッグ用に詳細分析結果を表示するコンポーネント
function AdvancedAnalysisDetails({ analysis }: { analysis: AdvancedAnalysisResult }) {
    if (!analysis || !analysis.success) {
        return null;
    }

    return (
        <div className="mt-4 p-3 bg-gray-50 rounded-lg text-left text-xs text-gray-600">
            <h4 className="text-sm font-semibold text-gray-700 mb-2">詳細分析 (デバッグ用)</h4>
            <p><strong>総合スコア (Python):</strong> {analysis.overallScore?.toFixed(2)}</p>
            {analysis.katakanaDetection && (
                <p><strong>カタカナ検出:</strong> {analysis.katakanaDetection.detected ? 'はい' : 'いいえ'} (信頼度: {analysis.katakanaDetection.confidence.toFixed(2)})</p>
            )}
            {analysis.pitchAnalysis && (
                 <p><strong>平均ピッチ:</strong> {analysis.pitchAnalysis.mean_pitch?.toFixed(2)} Hz</p>
            )}
            {analysis.rhythmAnalysis && (
                 <p><strong>テンポ:</strong> {analysis.rhythmAnalysis.tempo?.toFixed(2)} BPM</p>
            )}
        </div>
    );
}


export function AISpeakingPractice({
  targetText,
  targetMeaning,
  onComplete,
  onIncorrect,
  onNextQuestion
}: AISpeakingPracticeProps) {
  const [isRecording, setIsRecording] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [evaluationResult, setEvaluationResult] = useState<PronunciationResult | null>(null)
  const mediaRecorder = useRef<MediaRecorder | null>(null)
  const audioChunks = useRef<Blob[]>([])
  const recorderMimeType = useRef<string>('')

  // Reset component state when the phrase changes
  useEffect(() => {
    setEvaluationResult(null);
    setIsProcessing(false);
    setIsRecording(false);
  }, [targetText]);

  const audioBufferToWav = (buffer: AudioBuffer): Blob => {
    const numOfChan = buffer.numberOfChannels
    const length = buffer.length * numOfChan * 2 + 44
    const wavBuffer = new ArrayBuffer(length)
    const view = new DataView(wavBuffer)
    let pos = 0

    const setUint16 = (data: number) => {
      view.setUint16(pos, data, true)
      pos += 2
    }
    const setUint32 = (data: number) => {
      view.setUint32(pos, data, true)
      pos += 4
    }

    // RIFF header
    setUint32(0x46464952) // "RIFF"
    setUint32(length - 8)
    setUint32(0x45564157) // "WAVE"
    // fmt sub-chunk
    setUint32(0x20746d66) // "fmt "
    setUint32(16)
    setUint16(1) // PCM
    setUint16(numOfChan)
    setUint32(buffer.sampleRate)
    setUint32(buffer.sampleRate * 2 * numOfChan) // byte rate
    setUint16(numOfChan * 2) // block align
    setUint16(16) // bits per sample
    // data sub-chunk
    setUint32(0x61746164) // "data"
    setUint32(length - pos - 4)

    const channels = []
    for (let i = 0; i < buffer.numberOfChannels; i++) {
      channels.push(buffer.getChannelData(i))
    }

    let offset = 0
    while (pos < length) {
      for (let i = 0; i < numOfChan; i++) {
        const sample = Math.max(-1, Math.min(1, channels[i][offset]))
        view.setInt16(pos, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
        pos += 2
      }
      offset++
    }

    return new Blob([view], { type: 'audio/wav' })
  }

  const convertToWav = async (blob: Blob): Promise<Blob> => {
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 })
    const arrayBuffer = await blob.arrayBuffer()

    if (arrayBuffer.byteLength < 100) { // Check for minimal size
        throw new Error("Cannot process empty or very small audio file.");
    }
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer)
    return audioBufferToWav(audioBuffer)
  }

  const startRecording = async () => {
    setEvaluationResult(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { sampleRate: 16000, channelCount: 1 }
      })
      
      const mimeTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/wav'];
      const supportedMimeType = mimeTypes.find(type => MediaRecorder.isTypeSupported(type));
      
      if (!supportedMimeType) {
        alert("Your browser does not support audio recording.");
        return;
      }
      recorderMimeType.current = supportedMimeType;

      const recorder = new MediaRecorder(stream, { mimeType: recorderMimeType.current })
      mediaRecorder.current = recorder
      audioChunks.current = []
      recorder.ondataavailable = (event) => audioChunks.current.push(event.data)
      recorder.onstop = processSpeech
      recorder.start()
      setIsRecording(true)
    } catch (error) {
      console.error("Microphone access error:", error)
      alert("Please allow microphone access.")
    }
  }

  const stopRecording = () => {
    if (mediaRecorder.current && mediaRecorder.current.state === "recording") {
      mediaRecorder.current.stop()
      mediaRecorder.current.stream.getTracks().forEach(track => track.stop())
      setIsRecording(false)
      setIsProcessing(true)
    }
  }

  const processSpeech = async () => {
    if (audioChunks.current.length === 0) {
      setIsProcessing(false)
      return
    }

    try {
      const audioBlob = new Blob(audioChunks.current, { type: recorderMimeType.current })
      
      if (audioBlob.size < 1000) {
        alert("Recorded audio is too short or silent. Please try again.");
        setIsProcessing(false);
        onIncorrect();
        return;
      }
      
      const wavBlob = await convertToWav(audioBlob)

      const formData = new FormData()
      formData.append("audio", wavBlob, "recording.wav")
      formData.append("referenceText", targetText)
      
      const response = await fetch("/api/speech-evaluation", {
        method: "POST",
        body: formData,
      })
      const result: PronunciationResult = await response.json()

      if (response.ok) {
        setEvaluationResult(result)
        console.log("Evaluation Result:", result); // デバッグ用に結果をコンソール出力
        if (result.isPass) {
          onComplete(result.pronunciationScore || 0)
        } else {
          onIncorrect()
        }
      } else {
        throw new Error(result.error || "Evaluation failed")
      }

    } catch (error) {
      console.error("Evaluation processing error:", error)
      alert(`An error occurred during processing: ${error instanceof Error ? error.message : 'Unknown error'}`)
      setEvaluationResult(null)
      onIncorrect()
    } finally {
      setIsProcessing(false)
    }
  }
  
  const handleRetry = () => {
    setEvaluationResult(null);
    onIncorrect();
  }

  if (evaluationResult) {
    const { overallGrade, isPass, improvements, pronunciationScore, positives, feedback, recognizedText, advancedAnalysis } = evaluationResult;
    return (
      <Card className={`p-6 text-center space-y-4 rounded-2xl ${isPass ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
        <div className="flex items-center justify-center gap-4">
           <h3 className={`text-6xl font-bold ${isPass ? 'text-green-500' : 'text-red-500'}`}>{overallGrade}</h3>
           <div>
              <p className={`px-4 py-1 rounded-full text-lg font-semibold ${isPass ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {isPass ? 'Pass' : 'Try Again'}
              </p>
              <p className="text-sm text-slate-500 mt-1">Score: {pronunciationScore}/100</p>
           </div>
        </div>

        <div className="text-left bg-white p-4 rounded-lg space-y-3">
            <h4 className="font-bold text-slate-700">Feedback</h4>
            <p className="text-sm text-slate-600">{feedback}</p>
            
            {positives && positives.length > 0 && (
              <div>
                <h5 className="text-xs font-medium text-green-600 mb-1">Good Points</h5>
                <ul className="text-xs text-gray-700 space-y-1">
                  {positives.map((positive, index) => (
                    <li key={index} className="flex items-center">
                      <span className="text-green-500 mr-2">✓</span>
                      {positive}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            
            {improvements && improvements.length > 0 && (
              <div>
                <h5 className="text-xs font-medium text-orange-600 mb-1">Areas for Improvement</h5>
                <ul className="text-xs text-gray-700 space-y-1">
                  {improvements.map((improvement, index) => (
                    <li key={index} className="flex items-center">
                      <span className="text-orange-500 mr-2">→</span>
                      {improvement}
                    </li>
                  ))}
                </ul>
              </div>
            )}
        </div>

        {recognizedText && (
          <div className="bg-white p-3 rounded">
            <h5 className="text-xs font-medium text-gray-600 mb-1">Recognized Text</h5>
            <p className="text-sm text-gray-800">"{recognizedText}"</p>
          </div>
        )}
        
        {advancedAnalysis && <AdvancedAnalysisDetails analysis={advancedAnalysis} />}
        
        <div className="flex flex-col space-y-3 pt-2">
            <Button onClick={onNextQuestion} size="lg">
                Next
            </Button>
            {!isPass && (
                <Button onClick={handleRetry} variant="outline" size="lg">
                    Retry
                </Button>
            )}
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center space-y-6">
        <Button
          onClick={isRecording ? stopRecording : startRecording}
          disabled={isProcessing}
          size="lg"
          className={`w-32 h-32 rounded-full text-white transition-all duration-300 ${isRecording ? 'bg-red-500 animate-pulse' : 'bg-blue-500 hover:bg-blue-600'}`}
        >
          {isProcessing ? (
            <span className="text-base font-semibold animate-pulse">
              Evaluating...
            </span>
          ) : (
            isRecording ? <Square className="w-12 h-12" /> : <Mic className="w-12 h-12" />
          )}
        </Button>
        <Button variant="outline" onClick={onNextQuestion} disabled={isProcessing}>
          <SkipForward className="w-4 h-4 mr-2" />
          Skip
        </Button>
      </div>
    </div>
  )
}
