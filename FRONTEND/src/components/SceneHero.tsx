import type { CSSProperties, ReactNode } from 'react'

/** A cinematic page opener: footage behind, a veil for legibility, the page title set over it. */
export default function SceneHero({ media, title, sub, children, above, className = '' }: {
  media: ReactNode
  title: ReactNode
  sub?: ReactNode
  children?: ReactNode
  above?: ReactNode
  className?: string
}) {
  return (
    <section className={`hero ${className}`}>
      <div className="hero-media grain" aria-hidden="true">{media}</div>
      <div className="hero-veil" aria-hidden="true" />
      <div className="wrap hero-copy">
        {above && <div className="hero-above rise">{above}</div>}
        <h1 className="rise" style={{ '--i': 1 } as CSSProperties}>{title}</h1>
        {sub && <p className="hero-sub rise" style={{ '--i': 2 } as CSSProperties}>{sub}</p>}
        {children && <div className="hero-actions rise" style={{ '--i': 3 } as CSSProperties}>{children}</div>}
      </div>
    </section>
  )
}
