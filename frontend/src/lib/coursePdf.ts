export type ExtractedAssignment = {
  title: string
  description: string | null
  due_date: string | null
  due_date_text: string | null
  category: 'assignment' | 'exam' | 'quiz' | 'reading' | 'project' | 'study_task' | 'other'
  priority: 'low' | 'normal' | 'high'
  page: number | null
}

export type ExtractedCourse = {
  course: {
    name: string | null
    code: string | null
    institution: string | null
    term: string | null
    instructor: string | null
    description: string | null
  }
  assignments: ExtractedAssignment[]
  course_details: Array<{ label: string; value: string; page: number | null }>
  uncertainties: string[]
}

const API_BASE_URL = (() => {\n  let value = import.meta.env.VITE_API_BASE_URL?.trim() || 'https://l-e-o-n.onrender.com'\n  while (value.endsWith('/')) value = value.slice(0, -1)\n  return value\n})()

export async function extractCoursePdf(file: File, accessToken: string): Promise<ExtractedCourse> {
  if (file.type && file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Please choose a PDF file.')
  }
  if (file.size > 20 * 1024 * 1024) throw new Error('Please keep PDFs under 20 MB.')
  const body = new FormData()
  body.append('file', file)
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/api/courses/extract-pdf`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body,
    })
  } catch {
    throw new Error('Could not reach LEON. Check the backend connection and try again.')
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = payload && typeof payload.detail === 'string' ? payload.detail : 'LEON could not analyse this PDF.'
    throw new Error(detail)
  }
  return payload as ExtractedCourse
}
