import brandMark from '../assets/brand-mark.png'

export function BrandMark(): React.JSX.Element {
  return <img className="brand-mark" src={brandMark} alt="" aria-hidden="true" draggable={false} data-testid="brand-mark"/>
}
