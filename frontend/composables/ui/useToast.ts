import { toast } from 'vue-sonner'
import { haptic } from '../../utils/haptics'

export function useToast() {
  return {
    success: (message: string, description?: string) => { haptic('success'); return toast.success(message, { description }) },
    error: (message: string, description?: string) => { haptic('error'); return toast.error(message, { description }) },
    warning: (message: string, description?: string) => { haptic('warning'); return toast.warning(message, { description }) },
    info: (message: string, description?: string) => toast.info(message, { description }),
    loading: (message: string) => toast.loading(message),
    dismiss: (id?: string | number) => toast.dismiss(id),
  }
}
