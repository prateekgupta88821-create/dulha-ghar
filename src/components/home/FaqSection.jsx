import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import { FAQ_ITEMS } from '../../data/landingContent'

export default function FaqSection() {
  const [openId, setOpenId] = useState(FAQ_ITEMS[0].id)

  const toggleItem = (id) => {
    setOpenId((prev) => (prev === id ? null : id))
  }

  return (
    <section
      id="faq"
      className="scroll-mt-20 border-t border-[#D4AF37]/20 bg-white py-16 sm:py-20"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#D4AF37]">
            Questions &amp; Answers
          </p>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#11121B] sm:text-4xl">
            Frequently Asked Questions
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-[#777777] sm:text-base">
            Everything you need to know about earning stamps and unlocking gifts
            at {BRAND_CONFIG.shopName} &mdash; {BRAND_CONFIG.tagline}.
          </p>
        </div>

        <div className="mt-10 divide-y divide-[#11121B]/10 border-y border-[#11121B]/10">
          {FAQ_ITEMS.map((item) => {
            const isOpen = openId === item.id
            const panelId = `faq-panel-${item.id}`
            const buttonId = `faq-button-${item.id}`

            return (
              <div key={item.id} className="py-4">
                <h3>
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleItem(item.id)}
                    className="flex w-full items-center justify-between gap-4 py-2 text-left text-base font-medium text-[#11121B] hover:text-[#242424] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
                  >
                    <span>{item.question}</span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[#D4AF37] transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </h3>
                {isOpen && (
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    className="pt-2 pr-8 pb-2 text-sm leading-relaxed text-[#777777]"
                  >
                    {item.answer}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
