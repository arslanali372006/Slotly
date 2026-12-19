import { useParams } from 'react-router-dom'
import { PagePlaceholder } from './PagePlaceholder'

export default function SalonPage() {
  const { slug } = useParams()
  return <PagePlaceholder titleKey={slug ? 'app.salonPage' : 'app.notFoundTitle'} />
}
