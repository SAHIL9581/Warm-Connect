import { Link } from 'react-router-dom'
import { Logo } from '../components/domain'

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <Logo className="mx-auto size-16 opacity-60" />
      <h1 className="mt-4 font-display text-3xl font-semibold">This page went out into the cold</h1>
      <p className="mt-2 text-slate-600">We couldn't find what you were looking for.</p>
      <Link to="/" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-ember-600 px-5 font-semibold text-white hover:bg-ember-700">Back to the cold map</Link>
    </div>
  )
}
