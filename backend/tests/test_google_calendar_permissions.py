import unittest
from unittest.mock import AsyncMock, patch

from app.main import app
from app.services import google_calendar


class GoogleCalendarPermissionTests(unittest.IsolatedAsyncioTestCase):
    async def test_requested_scope_is_read_only(self):
        self.assertEqual(
            google_calendar.SCOPES,
            "https://www.googleapis.com/auth/calendar.events.readonly",
        )

    async def test_read_only_connection_does_not_advertise_write_access(self):
        with patch(
            "app.services.google_calendar._load_connection",
            new=AsyncMock(return_value={
                "scope": "https://www.googleapis.com/auth/calendar.events.readonly"
            }),
        ):
            status = await google_calendar.connection_status("user-1")

        self.assertTrue(status["connected"])
        self.assertTrue(status["read_only"])
        self.assertFalse(status["can_write"])
        self.assertFalse(status["requires_reconnect"])

    async def test_legacy_write_scope_is_flagged_for_reconnect(self):
        with patch(
            "app.services.google_calendar._load_connection",
            new=AsyncMock(return_value={
                "scope": "https://www.googleapis.com/auth/calendar.events"
            }),
        ):
            status = await google_calendar.connection_status("user-1")

        self.assertTrue(status["connected"])
        self.assertFalse(status["can_write"])
        self.assertTrue(status["requires_reconnect"])

    def test_google_study_event_write_route_is_not_registered(self):
        paths = {route.path for route in app.routes}
        self.assertNotIn("/api/integrations/google/study-events", paths)


if __name__ == "__main__":
    unittest.main()
