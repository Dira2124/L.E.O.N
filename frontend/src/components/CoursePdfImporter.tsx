import { useState } from 'react'
import { FileText, FileUp, LoaderCircle, RotateCcw } from 'lucide-react'
import { extractCoursePdf, type ExtractedCourse } from '../lib/coursePdf'
import { getSupabaseClient } from '../lib/supabase'
import './CoursePdfImporter.css'

export function CoursePdfImporter() {
  const [result, setResult] = useState<ExtractedCourse | null>(null)
  const [filename, setFilename] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function analyse(file?: File) {
    if (!file) return
    setBusy(true)
    setError('')
    setResult(null)
    setFilename(file.name)
    try {
      const { data: { session } } = await getSupabaseClient().auth.getSession()
      if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')
      setResult(await extractCoursePdf(file, session.access_token))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyse this PDF.')
    } finally {
      setBusy(false)
    }
  }

  function downloadJson() {
    if (!result) return
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    const baseName = filename.toLowerCase().endsWith('.pdf') ? filename.slice(0, -4) : filename
    link.download = (baseName || 'course-extraction') + '-extracted.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  const courseName = result?.course.name || 'Course details not identified'

  return (
    <section className="diya-pdf-panel">
      <div className="diya-pdf-heading">
        <div>
          <span className="diya-pdf-eyebrow">DIYA'S PERSONAL WORKSPACE</span>
          <h2>PDF course reader</h2>
          <p>Upload a course outline, syllabus, study plan, certification guide or assignment brief. LEON reads text and scanned pages, then finds course details and actionable work.</p>
        </div>
        <div className="diya-pdf-mark"><FileText size={23}/></div>
      </div>

      <label className="diya-pdf-upload">
        {busy ? <LoaderCircle className="diya-pdf-spinner" size={19}/> : <FileUp size={19}/>}
        <span>{busy ? 'Reading and extracting your PDF…' : 'Choose a PDF to analyse'}</span>
        <small>PDF · up to 20 MB · scanned pages supported</small>
        <input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={event => void analyse(event.target.files?.[0])}/>
      </label>

      {error && <p className="diya-pdf-error" role="alert">{error}</p>}
      {busy && <p className="diya-pdf-status" role="status">LEON is reviewing every page for course identity, deadlines, assignments, readings and study milestones. Longer documents may take a little longer.</p>}

      {result && (
        <div className="diya-pdf-results">
          <div className="diya-pdf-result-top">
            <div><span className="diya-pdf-eyebrow">EXTRACTION COMPLETE</span><h3>{courseName}</h3><p>{filename}</p></div>
            <button type="button" className="diya-pdf-secondary" onClick={downloadJson}>Download JSON</button>
          </div>
          <div className="diya-pdf-course-grid">
            {([
              ['Course code', result.course.code],
              ['Institution', result.course.institution],
              ['Term', result.course.term],
              ['Instructor', result.course.instructor],
            ] as const).filter(([, value]) => value).map(([label, value]) => <div className="diya-pdf-course-field" key={label}><span>{label}</span><strong>{value}</strong></div>)}
          </div>
          {result.course.description && <p className="diya-pdf-description">{result.course.description}</p>}

          <div className="diya-pdf-section-title"><h3>Assignments and study tasks</h3><span>{result.assignments.length} found</span></div>
          {result.assignments.length ? <div className="diya-pdf-assignment-list">{result.assignments.map((item, index) => <article className="diya-pdf-assignment" key={index}>
            <div><strong>{item.title}</strong>{item.description && <p>{item.description}</p>}<small>{item.category.replace('_', ' ')}{item.page ? ` · page ${item.page}` : ''}</small></div>
            <span className="diya-pdf-due">{item.due_date || item.due_date_text || 'No date stated'}</span>
          </article>)}</div> : <p className="diya-pdf-empty">No actionable assignments or milestones were confidently identified.</p>}

          {result.course_details.length > 0 && <>
            <div className="diya-pdf-section-title"><h3>Additional course details</h3><span>{result.course_details.length} found</span></div>
            <div className="diya-pdf-details">{result.course_details.map((item, index) => <div key={index}><strong>{item.label}</strong><p>{item.value}</p>{item.page && <small>Page {item.page}</small>}</div>)}</div>
          </>}

          {result.uncertainties.length > 0 && <div className="diya-pdf-notes"><strong>Items to review</strong>{result.uncertainties.map((item, index) => <p key={index}>{item}</p>)}</div>}
          <button type="button" className="diya-pdf-reset" onClick={() => { setResult(null); setFilename(''); setError('') }}><RotateCcw size={14}/> Analyse another PDF</button>
          <p className="diya-pdf-disclaimer">Review extracted dates and details against the original PDF before relying on them. Nothing is added to your courses or tasks automatically.</p>
        </div>
      )}
    </section>
  )
}
