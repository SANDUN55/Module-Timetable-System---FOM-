export function BannerArtwork() {
  return <svg className="home-banner-artwork" viewBox="0 0 640 420" fill="none" aria-hidden="true" focusable="false">
    <g stroke="#F4CF9F" strokeWidth=".8" strokeOpacity=".38">
      {Array.from({ length: 18 }, (_, index) => <path key={index} d="M28 426C209 357 69 201 279 219S472 408 651 123" transform={`translate(${index * 6}, ${-index * 7})`} />)}
    </g>
    <g stroke="#F8DCC2" strokeWidth=".65" strokeOpacity=".17">
      <path d="M397 40h176v176M425 12v232M453 12v232M481 12v232M509 12v232M537 12v232M369 68h232M369 96h232M369 124h232M369 152h232M369 180h232" />
    </g>
    <g fill="#F8DCC2" fillOpacity=".28">
      {Array.from({ length: 24 }, (_, index) => <circle key={index} cx={392 + (index % 6) * 17} cy={293 + Math.floor(index / 6) * 17} r="1" />)}
    </g>
  </svg>
}

export function TodayArtwork() {
  return <svg className="home-today-artwork" viewBox="0 0 130 140" fill="none" aria-hidden="true" focusable="false">
    <g stroke="#BD9264" strokeWidth=".85" strokeOpacity=".6">
      {Array.from({ length: 7 }, (_, index) => <path key={index} d="M143 139C89 141 60 114 70 79S113 49 139 9" transform={`translate(${-index * 7}, ${index * 5})`} />)}
    </g>
  </svg>
}
