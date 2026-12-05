import { unwrapData } from '~/utils/unwrapData'

export type JobApplicationStatus = 'PENDING' | 'SEEN' | 'IN_PROGRESS' | 'ACCEPTED' | 'REJECTED'

export const APPLICATION_STATUS_LABELS: Record<JobApplicationStatus, string> = {
  PENDING: 'Enviada',
  SEEN: 'Vista',
  IN_PROGRESS: 'En proceso',
  ACCEPTED: 'Aceptada',
  REJECTED: 'No seleccionada',
}

export const APPLICATION_STATUS_CLASSES: Record<JobApplicationStatus, string> = {
  PENDING: 'bg-gray-100 text-gray-600',
  SEEN: 'bg-blue-100 text-blue-700',
  IN_PROGRESS: 'bg-amber-100 text-amber-700',
  ACCEPTED: 'bg-green-100 text-green-700',
  REJECTED: 'bg-red-100 text-red-700',
}

/** Mi postulación a un empleo (GET /jobs/applications/mine). */
export interface MyJobApplication {
  id: string
  jobId: string
  status: JobApplicationStatus
  coverLetter: string | null
  createdAt: string
  job: {
    id: string
    title: string
    status: 'ACTIVE' | 'PAUSED' | 'INACTIVE' | 'CLOSED'
    employer: { id: string; firstName: string; lastName: string; username: string | null; avatar: string | null }
  }
}

/** Postulante a un empleo mío (GET /jobs/:id/applications). */
export interface JobApplicant {
  id: string
  status: JobApplicationStatus
  coverLetter: string | null
  // Lo que el candidato eligió compartir al postularse.
  phone: string | null
  email: string | null
  createdAt: string
  applicant: { id: string; firstName: string; lastName: string; username: string | null; avatar: string | null }
}

export interface ApplyPayload {
  jobId: string
  coverLetter?: string
  phone?: string
  email?: string
}

// Compartido entre la búsqueda y "Mis postulaciones": saber a qué empleos ya
// me postulé permite mostrar "Ya te postulaste" sin pedirlo por cada tarjeta.
const myApplications = ref<MyJobApplication[]>([])
const myApplicationsLoaded = ref(false)
const myApplicationsLoading = ref(false)

export const useJobApplications = () => {
  const { get, post, patch } = useApi()

  async function fetchMyApplications(force = false) {
    if (myApplicationsLoading.value || (myApplicationsLoaded.value && !force)) return
    myApplicationsLoading.value = true
    try {
      myApplications.value = unwrapData(await get<{ data: MyJobApplication[] }>('/jobs/applications/mine'))
      myApplicationsLoaded.value = true
    } finally {
      myApplicationsLoading.value = false
    }
  }

  function applicationFor(jobId: string): MyJobApplication | undefined {
    return myApplications.value.find(a => a.jobId === jobId)
  }

  async function applyToJob(payload: ApplyPayload) {
    const created = unwrapData(await post<{ data: { id: string; jobId: string; status: JobApplicationStatus; coverLetter: string | null; createdAt: string } }>('/jobs/applications', payload))
    // Se recarga para tener el empleo y el empleador de la postulación.
    await fetchMyApplications(true)
    return created
  }

  async function fetchJobApplicants(jobId: string): Promise<JobApplicant[]> {
    return unwrapData(await get<{ data: JobApplicant[] }>(`/jobs/${encodeURIComponent(jobId)}/applications`))
  }

  async function setApplicantStatus(applicationId: string, status: JobApplicationStatus) {
    return unwrapData(
      await patch<{ data: { id: string; status: JobApplicationStatus } }>(
        `/jobs/applications/${encodeURIComponent(applicationId)}/status`,
        { status },
      ),
    )
  }

  return {
    myApplications,
    myApplicationsLoading,
    fetchMyApplications,
    applicationFor,
    applyToJob,
    fetchJobApplicants,
    setApplicantStatus,
  }
}
