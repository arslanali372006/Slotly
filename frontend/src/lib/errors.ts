import { ApiError } from '../api/client'
import i18n from '../i18n'

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message
  }
  return i18n.t('errors.unexpected')
}
