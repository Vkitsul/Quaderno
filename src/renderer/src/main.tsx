import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import 'katex/dist/katex.min.css'
import './styles/base.css'
import './styles/app.css'
import './styles/editor.css'
import './styles/pdf.css'
import './styles/canvas.css'
import './styles/study.css'
import './styles/course.css'
import './styles/session.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<App />)
