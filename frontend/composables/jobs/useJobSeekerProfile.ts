import { computed } from 'vue'
import { useProfileActivations } from '~/composables/users/useProfileActivations'
import { useConfirm } from '~/composables/ui/useConfirm'
import { useToast } from '~/composables/ui/useToast'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'

/**
 * Perfil de Candidato de empleo: postularse lo exige, pero se activa solo (sin
 * aprobación). En vez de esconder los empleos a quien no lo tiene, se ofrece
 * activarlo en el momento de postularse. Vale igual para quien ya es Negocio o
 * Profesional: es un perfil personal y no choca con ellos.
 */
export function useJobSeekerProfile() {
  const { mine, fetchMine, create, reactivate } = useProfileActivations()
  const { confirm } = useConfirm()
  const toast = useToast()

  const jobSeeker = computed(() => mine.value.find((p) => p.type === 'JOB_SEEKER'))
  const hasProfile = computed(() => jobSeeker.value?.status === 'ACTIVE')

  /**
   * true si ya hay perfil activo o el usuario acaba de activarlo; false si lo
   * rechazó o no se pudo (un admin lo suspendió: no se revierte desde aquí).
   */
  async function ensureActive(): Promise<boolean> {
    await fetchMine().catch(() => undefined)
    if (hasProfile.value) return true

    const current = jobSeeker.value
    if (current?.status === 'SUSPENDED' && !current.suspendedBySelf) {
      toast.error('Tu perfil de Candidato está suspendido. Contacta a soporte para poder postularte.')
      return false
    }

    return confirm({
      title: 'Activa tu perfil de Candidato',
      message:
        'Para postularte a un empleo necesitamos tu perfil de Candidato. Es un clic, sin aprobación, ' +
        'y no cambia tu cuenta ni tus otros perfiles.',
      confirmText: 'Activar y continuar',
      cancelText: 'Ahora no',
      variant: 'primary',
      onConfirm: async () => {
        try {
          if (current?.status === 'SUSPENDED') await reactivate(current.id)
          else await create({ type: 'JOB_SEEKER' })
        } catch (e) {
          return getApiErrorMessage(e, 'No se pudo activar tu perfil. Inténtalo de nuevo.')
        }
      },
    })
  }

  return { hasProfile, fetchMine, ensureActive }
}
