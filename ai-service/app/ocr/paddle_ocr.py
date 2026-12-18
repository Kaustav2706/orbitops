from dataclasses import dataclass
from typing import Literal
import numpy as np


OcrEngineName = Literal["paddleocr", "rapidocr", "none"]


@dataclass
class OcrResult:
    text: str
    avg_confidence: float
    engine: OcrEngineName
    warnings: list[str]


class UnifiedOcrEngine:
    def __init__(self) -> None:
        self._engine_name: OcrEngineName | None = None
        self._paddle_instance: object | None = None
        self._rapid_instance: object | None = None

    def _init_engine(self) -> OcrEngineName:
        if self._engine_name is not None:
            return self._engine_name

        try:
            from paddleocr import PaddleOCR  # type: ignore[import-not-found]

            self._paddle_instance = PaddleOCR(use_angle_cls=True, lang="en", show_log=False)
            self._engine_name = "paddleocr"
            return self._engine_name
        except Exception:
            pass

        try:
            from rapidocr_onnxruntime import RapidOCR  # type: ignore[import-not-found]

            self._rapid_instance = RapidOCR()
            self._engine_name = "rapidocr"
            return self._engine_name
        except Exception:
            self._engine_name = "none"
            return self._engine_name

    def run_ocr(self, image_rgb: np.ndarray) -> OcrResult:
        engine = self._init_engine()
        if engine == "paddleocr" and self._paddle_instance is not None:
            try:
                raw = self._paddle_instance.ocr(image_rgb, cls=True)  # type: ignore[attr-defined]
                lines: list[str] = []
                scores: list[float] = []
                if isinstance(raw, list):
                    for page in raw:
                        if not isinstance(page, list):
                            continue
                        for item in page:
                            if isinstance(item, (list, tuple)) and len(item) >= 2:
                                text_pair = item[1]
                                if isinstance(text_pair, (list, tuple)) and len(text_pair) >= 2:
                                    lines.append(str(text_pair[0]))
                                    scores.append(float(text_pair[1]))
                avg = sum(scores) / len(scores) if scores else 0.0
                return OcrResult(
                    text="\n".join(lines),
                    avg_confidence=max(0.0, min(1.0, avg)),
                    engine="paddleocr",
                    warnings=[],
                )
            except Exception:
                return OcrResult(
                    text="",
                    avg_confidence=0.0,
                    engine="paddleocr",
                    warnings=["OCR_RUNTIME_FAILED"],
                )

        if engine == "rapidocr" and self._rapid_instance is not None:
            try:
                result, _ = self._rapid_instance(image_rgb)  # type: ignore[operator]
                lines = []
                scores = []
                if isinstance(result, list):
                    for item in result:
                        if isinstance(item, (list, tuple)) and len(item) >= 3:
                            lines.append(str(item[1]))
                            scores.append(float(item[2]))
                avg = sum(scores) / len(scores) if scores else 0.0
                return OcrResult(
                    text="\n".join(lines),
                    avg_confidence=max(0.0, min(1.0, avg)),
                    engine="rapidocr",
                    warnings=[],
                )
            except Exception:
                return OcrResult(
                    text="",
                    avg_confidence=0.0,
                    engine="rapidocr",
                    warnings=["OCR_RUNTIME_FAILED"],
                )

        return OcrResult(
            text="",
            avg_confidence=0.0,
            engine="none",
            warnings=["OCR_ENGINE_UNAVAILABLE"],
        )


ocr_engine = UnifiedOcrEngine()
