import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import driverIcon from '../assets/Driver.png'
import favoriteSlotIcon from '../assets/Favorite.png'
import homeSlotIcon from '../assets/Home.png'
import planeIcon from '../assets/Plan.png'
import arrowRightIcon from '../assets/arrow-sm-right-svgrepo-com.svg?url'
import taxiArt from '../assets/taxicartoon.png'
import taxiCtaIcon from '../assets/taxi-svgrepo-com.svg?url'
import workSlotIcon from '../assets/Work.png'
import { readSessionUsername } from '../auth'
import { BrandMark, Screen } from '../components/Shell'
import { PlacePicker } from '../components/PlacePicker'
import { useTr } from '../i18n'
import { SLOT_LABELS } from '../labels'
import { useTrip } from '../TripContext'
import type { Place, SavedSlotId } from '../types'

const SLOT_ICONS: Record<SavedSlotId, string> = {
  home: homeSlotIcon,
  work: workSlotIcon,
  favorite: favoriteSlotIcon,
}

function SlotIcon({ id }: { id: SavedSlotId }) {
  return <img src={SLOT_ICONS[id]} alt="" />
}

export function HomeScreen() {
  const navigate = useNavigate()
  const { resetTrip, you, setYou, savedSlots, setSavedPlace } = useTrip()
  const [editing, setEditing] = useState<SavedSlotId | null>(null)
  const tr = useTr()

  const origin = you.origin
  const destination = you.destination

  function applyPlace(_field: 'origin' | 'destination', place: Place) {
    if (!editing) return
    setSavedPlace(editing, place)
    setYou({ ...you, destination: place })
  }

  function startRide() {
    if (!readSessionUsername()) {
      navigate('/login')
      return
    }
    resetTrip()
    navigate('/ride/demand')
  }

  return (
    <Screen withTabs>
      <div className="home-page">
        <BrandMark />
        <div className="home-hero-row">
          <h2 className="home-headline">
            {tr('Share the ride,', '一起搭車，')}
            <br />
            {tr('share the city.', '一起分擔。')}
          </h2>
          <img className="home-taxi" src={taxiArt} alt="" />
        </div>
        <p className="home-tag">
          {tr(
            'Turn different pickups and dropoffs into one shared taxi with a split fare.',
            '不同的上下車點，湊成一台共乘計程車，車資一起分。',
          )}
        </p>
        <button type="button" className="home-cta" onClick={startRide}>
          <img className="home-cta-ico" src={taxiCtaIcon} alt="" />
          {tr('Share a ride', '開始共乘')}
          <img className="home-arrow" src={arrowRightIcon} alt="" />
        </button>
        <p className="home-fine">
          {tr(
            'Free to cancel within 3 min after the taxi is dispatched. After that: NT$40.',
            '派車後 3 分鐘內取消免費，之後收 NT$40。',
          )}
        </p>

        <section className="home-saved">
          <div className="home-saved-head">
            <h3>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
                <path
                  d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <circle cx="12" cy="10" r="2" fill="currentColor" />
              </svg>
              {tr('Saved places', '常用地點')}
            </h3>
            <span>{tr('See all ›', '全部 ›')}</span>
          </div>
          <div className="home-slots">
            {savedSlots.map((slot) => (
              <button
                key={slot.id}
                type="button"
                className="home-slot"
                onClick={() => {
                  if (slot.place) {
                    if (!readSessionUsername()) {
                      navigate('/login')
                      return
                    }
                    setYou({ ...you, destination: slot.place })
                    navigate('/ride/demand')
                    return
                  }
                  setEditing(slot.id)
                }}
              >
                <span className="home-slot-ico">
                  <SlotIcon id={slot.id} />
                </span>
                <span className="home-slot-copy">
                  {slot.place ? (
                    <>
                      <b>{tr(...SLOT_LABELS[slot.id])}</b>
                      <small>{slot.place.name}</small>
                    </>
                  ) : (
                    <>
                      {tr(`Add ${SLOT_LABELS[slot.id][0].toLowerCase()}`, `新增${SLOT_LABELS[slot.id][1]}`)} <b>+</b>
                    </>
                  )}
                </span>
              </button>
            ))}
          </div>
        </section>

        <div className="home-promos">
          <article className="home-promo home-promo-dark">
            <span className="home-promo-ico" aria-hidden>
              <img src={driverIcon} alt="" />
            </span>
            <div>
              <h3>{tr('Designated driver', '代駕')}</h3>
              <p>{tr('A safer way home.', '安心回家。')}</p>
            </div>
            <img className="home-arrow" src={arrowRightIcon} alt="" />
          </article>
          <article className="home-promo home-promo-light">
            <span className="home-promo-ico" aria-hidden>
              <img src={planeIcon} alt="" />
            </span>
            <div>
              <h3>{tr('Airport transfer', '機場接送')}</h3>
              <p>{tr('Hassle-free to the airport.', '輕鬆到機場。')}</p>
            </div>
            <img className="home-arrow" src={arrowRightIcon} alt="" />
          </article>
        </div>
      </div>

      {editing ? (
        <PlacePicker
          picking="destination"
          origin={origin}
          destination={destination}
          onPick={applyPlace}
          onConfirm={() => setEditing(null)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Screen>
  )
}
