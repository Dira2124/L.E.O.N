import unittest

import pymupdf

from app.services.learning_plan import extract_learning_plan


class LearningPlanExtractionTests(unittest.TestCase):
    def make_pdf(self, text: str) -> bytes:
        document = pymupdf.open()
        page = document.new_page()
        page.insert_textbox(pymupdf.Rect(40, 40, 560, 760), text, fontsize=10)
        data = document.tobytes()
        document.close()
        return data

    def test_extracts_cs136_course_and_daily_milestones(self):
        data = self.make_pdf(
            "LEON | COURSE PLAN\n"
            "University of Waterloo\n"
            "CS 136 — C Programming Preparation\n"
            "Plan window: December 21 to December 31, 2026\n"
            "DAY 1 — MON, DEC 21 | C basics and setup\n"
            "• Set up a C compiler and compile a simple program.\n"
            "• Practise variables and functions.\n"
            "Deliverable: working C setup and three small programs.\n"
        )
        result = extract_learning_plan("cs136-plan.pdf", data)

        self.assertIsNotNone(result)
        assert result is not None
        self.assertEqual(result["course"]["course_code"], "CS 136")
        self.assertEqual(result["course"]["title"], "C Programming Preparation")
        self.assertEqual(len(result["study_plan"]), 1)
        self.assertEqual(result["study_plan"][0]["due_on"], "2026-12-21")
        self.assertIn("working C setup", result["study_plan"][0]["description"])

    def test_extracts_freecodecamp_course_title(self):
        data = self.make_pdf(
            "LEON LEARNING PLAN\n"
            "Course: freeCodeCamp Python Certification (Python V9)\n"
            "Plan period: December 21–25, 2026\n"
            "DAY 1 — MON, DEC 21 | Foundations\n"
            "• Review variables, data types and functions.\n"
            "Deliverable: foundations complete.\n"
        )
        result = extract_learning_plan("python-plan.pdf", data)

        self.assertIsNotNone(result)
        assert result is not None
        self.assertEqual(result["course"]["title"], "freeCodeCamp Python Certification (Python V9)")
        self.assertEqual(result["study_plan"][0]["due_on"], "2026-12-21")

    def test_non_learning_plan_is_left_for_syllabus_parser(self):
        data = self.make_pdf(
            "CS 136 Course Outline\n"
            "Instructor information and course schedule.\n"
        )
        self.assertIsNone(extract_learning_plan("syllabus.pdf", data))


if __name__ == "__main__":
    unittest.main()
