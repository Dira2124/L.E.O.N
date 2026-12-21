export type OutlineItem = {
  title: string
  description: string | null
  due_on: string | null
}

export type OutlineMeeting = {
  title: string
  description: string | null
  weekday: string | null
  start_time: string | null
  end_time: string | null
  location: string | null
  start_date: string | null
  end_date: string | null
  section: string | null
}

export type CourseOutlineDraft = {
  course: { course_code: string | null; title: string | null; section: string | null; sections: string[]; instructor: string | null }
  assignments: OutlineItem[]
  readings: OutlineItem[]
  exams: OutlineItem[]
  class_meetings: OutlineMeeting[]
  uncertainties: string[]
  study_plan?: OutlineItem[]
}

let apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() || 'https://l-e-o-n.onrender.com'
while (apiBaseUrl.endsWith('/')) {
  apiBaseUrl = apiBaseUrl.slice(0, -1)
}

export async function extractCourseOutline(file: File, accessToken: string): Promise<CourseOutlineDraft> {
  const body = new FormData()
  body.append('file', file)
  let response: Response
  try {
    response = await fetch(`${apiBaseUrl}/api/courses/extract-outline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body,
    })
  } catch {
    throw new Error('Could not reach LEON. Check that the backend is running and try again.')
  }
  let payload: unknown
  try { payload = await response.json() } catch { throw new Error('LEON returned an unreadable response.') }
  if (!response.ok) {
    const detail = typeof payload === 'object' && payload !== null && 'detail' in payload ? payload.detail : null
    throw new Error(typeof detail === 'string' ? detail : 'LEON could not read that course outline.')
  }
  return payload as CourseOutlineDraft
}
