import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.auth import get_current_supabase_user
from app.main import app
from app.services.ai import AIServiceError
from app.services.pdf_course_extractor import (
    MAX_PDF_BYTES,
    _normalise,
    extract_pdf_course_details,
)


class PdfCourseExtractorTests(unittest.TestCase):
    def test_normalise_preserves_course_and_deduplicates_assignments(self):
        result = _normalise({
            "course": {"name": "Introduction to Python", "code": "PY101"},
            "assignments": [
                {"title": "Project 1", "due_date": "2026-12-22", "category": "project"},
                {"title": "Project 1", "due_date": "2026-12-22", "category": "project"},
                {"title": "Read chapter 2", "due_date": "Friday", "due_date_text": "Friday", "category": "reading"},
            ],
            "course_details": [{"label": "Weight", "value": "30%"}],
            "uncertainties": [],
        })
        self.assertEqual(result["course"]["name"], "Introduction to Python")
        self.assertEqual(len(result["assignments"]), 2)
        self.assertIsNone(result["assignments"][1]["due_date"])
        self.assertEqual(result["assignments"][1]["due_date_text"], "Friday")
        self.assertEqual(result["course_details"][0]["label"], "Weight")

    def test_invalid_uploads_are_rejected_before_model_call(self):
        with self.assertRaises(AIServiceError) as raised:
            extract_pdf_course_details("notes.txt", b"not a pdf")
        self.assertEqual(raised.exception.status_code, 415)

        with self.assertRaises(AIServiceError) as raised:
            extract_pdf_course_details("notes.pdf", b"not a pdf")
        self.assertEqual(raised.exception.status_code, 422)

    def test_oversized_pdf_is_rejected(self):
        with self.assertRaises(AIServiceError) as raised:
            extract_pdf_course_details("large.pdf", b"%PDF-" + b"x" * MAX_PDF_BYTES)
        self.assertEqual(raised.exception.status_code, 413)


class PdfExtractionEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        app.dependency_overrides[get_current_supabase_user] = lambda: {"sub": "test-user"}

    def tearDown(self):
        app.dependency_overrides.pop(get_current_supabase_user, None)

    def test_endpoint_returns_structured_extraction(self):
        expected = {
            "course": {"name": "Python Foundations", "code": None, "institution": None, "term": None, "instructor": None, "description": None},
            "assignments": [{"title": "Build a calculator", "description": None, "due_date": "2026-12-22", "due_date_text": None, "category": "project", "priority": "normal", "page": 2}],
            "course_details": [],
            "uncertainties": [],
        }
        with patch("app.main.extract_pdf_course_details", return_value=expected):
            response = self.client.post(
                "/api/courses/extract-pdf",
                files={"file": ("course.pdf", b"%PDF-1.7 sample", "application/pdf")},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), expected)

    def test_endpoint_rejects_non_pdf_filename(self):
        response = self.client.post(
            "/api/courses/extract-pdf",
            files={"file": ("course.txt", b"not a PDF", "text/plain")},
        )
        self.assertEqual(response.status_code, 415)


if __name__ == "__main__":
    unittest.main()
