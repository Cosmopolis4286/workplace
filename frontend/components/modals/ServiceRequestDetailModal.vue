<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="show" class="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" @click="$emit('close')" />

        <div class="relative bg-white rounded-2xl shadow-2xl ring-1 ring-black/5 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">

          <!-- Header -->
          <div class="flex items-start justify-between px-5 py-4 border-b border-gray-100">
            <div class="flex items-center gap-3 min-w-0">
              <img loading="lazy" decoding="async"
                v-if="contactAvatarUrl"
                :src="contactAvatarUrl"
                class="h-9 w-9 rounded-full object-cover flex-shrink-0 ring-1 ring-inset ring-gray-100"
              />
              <div
                v-else
                class="h-9 w-9 rounded-full flex items-center justify-center flex-shrink-0 font-bold text-xs ring-1 ring-inset"
                :class="isProvider ? 'bg-red-50 text-red-600 ring-red-100' : 'bg-blue-50 text-blue-600 ring-blue-100'"
              >
                {{ contactInitial }}
              </div>
              <div class="min-w-0">
                <h2 class="text-[15px] font-semibold text-gray-900 truncate tracking-tight">{{ req.serviceName }}</h2>
                <p class="text-xs text-gray-400 mt-0.5">
                  {{ isProvider ? req.clientName : req.providerName }}
                  <span class="text-gray-300 mx-1">·</span>
                  <span :title="formatDateTime(req.createdAt)">{{ timeAgo(req.createdAt) }}</span>
                </p>
              </div>
            </div>
            <div class="flex items-center gap-2 flex-shrink-0 ml-3">
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold" :class="STATUS_CLASSES[req.status]">
                <component :is="STATUS_ICONS[req.status]" class="h-3 w-3" />
                {{ STATUS_LABELS[req.status] }}
              </span>
              <button class="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors" @click="$emit('close')">
                <XMarkIcon class="h-4.5 w-4.5" />
              </button>
            </div>
          </div>

          <!-- Body scrollable -->
          <div class="flex-1 overflow-y-auto">
            <div class="p-5 space-y-4">

              <!-- Grid info principal -->
              <div class="grid grid-cols-2 gap-3 bg-gray-50/70 rounded-xl p-4">
                <div>
                  <p class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">Modalidad</p>
                  <p class="text-sm text-gray-900 font-medium">{{ MODALITY_LABELS[req.modality] ?? req.modality }}</p>
                </div>
                <div>
                  <p class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">Fecha preferida</p>
                  <p class="text-sm text-gray-900 font-medium">{{ formatDate(req.preferredDate) }}</p>
                </div>
                <div v-if="req.price != null">
                  <p class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">Precio acordado</p>
                  <p class="text-sm text-gray-900 font-medium">${{ formatPrice(req.price) }}{{ req.priceUnit ? ' / ' + req.priceUnit : '' }}</p>
                  <p v-if="defaultRate" class="text-xs text-gray-400 font-medium">
                    {{ formatConversion(req.price, defaultRate) }}{{ req.priceUnit ? ` / ${req.priceUnit}` : '' }}
                  </p>
                </div>
                <div>
                  <p class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">Solicitud creada</p>
                  <p class="text-sm text-gray-900 font-medium" :title="formatDateTime(req.createdAt)">{{ timeAgo(req.createdAt) }}</p>
                  <p class="text-xs text-gray-400">{{ formatDateTime(req.createdAt) }}</p>
                </div>
              </div>

              <!-- Cronograma estimado, visible para ambas partes -->
              <div class="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 space-y-3">
                <div class="flex items-center gap-2 text-indigo-800">
                  <InformationCircleIcon class="h-4 w-4" />
                  <p class="text-xs font-semibold">Cronograma del servicio</p>
                </div>
                <div class="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p class="text-[10px] font-semibold uppercase tracking-wider text-indigo-500">Inicio estimado</p>
                    <p class="font-medium text-gray-800">{{ req.estimatedStartAt ? formatDateTime(req.estimatedStartAt) : 'Sin definir' }}</p>
                  </div>
                  <div>
                    <p class="text-[10px] font-semibold uppercase tracking-wider text-indigo-500">Finalización estimada</p>
                    <p class="font-medium text-gray-800">{{ req.estimatedCompletionAt ? formatDateTime(req.estimatedCompletionAt) : 'Sin definir' }}</p>
                  </div>
                </div>
                <form v-if="isProvider && ['CONTACTED', 'SCHEDULED', 'PREPARING', 'ON_THE_WAY', 'IN_PROGRESS', 'PAUSED', 'AWAITING_DELIVERY'].includes(req.status)" class="grid grid-cols-1 sm:grid-cols-2 gap-2" @submit.prevent="saveEta">
                  <label class="text-[11px] text-gray-600">Inicio
                    <input v-model="etaStartInput" type="datetime-local" class="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-xs" />
                  </label>
                  <label class="text-[11px] text-gray-600">Finalización
                    <input v-model="etaCompletionInput" type="datetime-local" class="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-xs" />
                  </label>
                  <input v-model="etaReason" maxlength="300" placeholder="Motivo del cambio (opcional)" class="sm:col-span-2 rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-xs" />
                  <div class="sm:col-span-2 flex justify-end">
                    <button type="submit" :disabled="savingEta" class="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{{ savingEta ? 'Guardando…' : 'Actualizar cronograma' }}</button>
                  </div>
                </form>
              </div>

              <!-- Comisión de plataforma — proveedor: lo que descuenta su billetera -->
              <div v-if="isProvider && req.platformFeePayer === 'PROVIDER' && req.platformFeeAmount" class="bg-amber-50 border border-amber-100 rounded-xl p-4 space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-amber-700 font-semibold">Precio acordado</span>
                  <span class="text-gray-700 font-medium">${{ formatPrice(req.price ?? 0) }}</span>
                </div>
                <div class="flex items-center justify-between text-xs">
                  <span class="text-amber-700 font-semibold">Comisión de plataforma ({{ req.platformFeeRate }}%)</span>
                  <span class="text-red-600 font-medium">-${{ formatPrice(req.platformFeeAmount) }}</span>
                </div>
                <div class="h-px bg-amber-200" />
                <div class="flex items-center justify-between text-sm">
                  <span class="text-amber-800 font-bold">Recibirás</span>
                  <span class="text-amber-800 font-bold">${{ formatPrice((req.price ?? 0) - req.platformFeeAmount) }}</span>
                </div>
              </div>

              <!-- Comisión de plataforma — cliente: por qué el precio final incluye un cargo -->
              <div v-if="!isProvider && req.platformFeePayer === 'CLIENT' && req.platformFeeAmount" class="bg-blue-50 border border-blue-100 rounded-xl p-4 space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-blue-700 font-semibold">Precio base del servicio</span>
                  <span class="text-gray-700 font-medium">${{ formatPrice((req.price ?? 0) - req.platformFeeAmount) }}</span>
                </div>
                <div class="flex items-center justify-between text-xs">
                  <span class="text-blue-700 font-semibold">Tasa de servicio ({{ req.platformFeeRate }}%)</span>
                  <span class="text-gray-700 font-medium">+${{ formatPrice(req.platformFeeAmount) }}</span>
                </div>
                <div class="h-px bg-blue-200" />
                <div class="flex items-center justify-between text-sm">
                  <span class="text-blue-800 font-bold">Total a pagar</span>
                  <span class="text-blue-800 font-bold">${{ formatPrice(req.price ?? 0) }}</span>
                </div>
              </div>

              <!-- Garantía de plataforma (escrow) -->
              <div v-if="req.escrowStatus && req.escrowStatus !== 'NONE'" class="rounded-xl p-4 border" :class="ESCROW_CLASSES[req.escrowStatus]">
                <div class="flex items-start gap-2.5">
                  <component :is="ESCROW_ICONS[req.escrowStatus]" class="h-4.5 w-4.5 flex-shrink-0 mt-0.5" />
                  <div class="min-w-0 flex-1">
                    <p class="text-sm font-semibold">{{ ESCROW_LABELS[req.escrowStatus] }}</p>
                    <p class="text-xs mt-0.5 opacity-90">{{ escrowDescription }}</p>
                  </div>
                  <span v-if="req.escrowAmount != null" class="text-sm font-bold flex-shrink-0">${{ formatPrice(req.escrowAmount) }}</span>
                </div>
                <button
                  v-if="!isProvider && req.escrowStatus === 'PENDING_FUNDS' && features.protectedPayments"
                  type="button"
                  class="mt-2.5 w-full text-xs font-semibold py-1.5 rounded-lg bg-white/70 hover:bg-white transition-colors"
                  @click="showEscrowFunding = true"
                >
                  Pagar garantía
                </button>

                <!-- Disputa: congela la garantía hasta que soporte decida -->
                <div v-if="req.escrowStatus === 'DISPUTED' && dispute" class="mt-2.5 text-xs rounded-lg bg-white/70 p-2.5">
                  <p class="font-semibold">
                    {{ dispute.raisedByRole === (isProvider ? 'PAYEE' : 'PAYER') ? 'Reportaste' : 'Se reportó' }} un problema el {{ formatShortDate(dispute.createdAt) }}:
                  </p>
                  <p class="italic mt-0.5">"{{ dispute.reason }}"</p>
                  <p class="mt-1 opacity-80">Soporte revisará el caso y decidirá a quién se entrega la garantía.</p>
                </div>
                <template v-if="req.escrowStatus === 'HELD' && ['CONTACTED', 'SCHEDULED', 'PREPARING', 'ON_THE_WAY', 'IN_PROGRESS', 'PAUSED', 'AWAITING_DELIVERY', 'COMPLETION_PENDING'].includes(req.status)">
                  <button
                    v-if="!disputing"
                    type="button"
                    class="mt-2.5 w-full text-xs font-semibold py-1.5 rounded-lg bg-white/70 hover:bg-white text-red-700 transition-colors"
                    @click="disputing = true"
                  >
                    Tengo un problema con {{ isProvider ? 'el cliente' : 'el trabajo' }}
                  </button>
                  <form v-else class="mt-2.5 space-y-2" @submit.prevent="openDispute">
                    <p class="text-xs">
                      La garantía queda congelada hasta que soporte revise el caso. Explica qué pasó:
                    </p>
                    <textarea
                      v-model="disputeReason"
                      rows="3"
                      maxlength="1000"
                      class="w-full text-sm rounded-lg border border-gray-200 p-2 text-gray-800"
                      placeholder="Ej. El técnico no vino en la fecha acordada"
                    />
                    <div class="flex justify-end gap-2">
                      <button type="button" class="btn-secondary text-xs py-1.5 px-3" :disabled="openingDispute" @click="disputing = false">Cancelar</button>
                      <button type="submit" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-60" :disabled="openingDispute || disputeReason.trim().length < 10">
                        {{ openingDispute ? 'Enviando…' : 'Abrir disputa' }}
                      </button>
                    </div>
                  </form>
                </template>
              </div>

              <!-- Ubicación (presencial) -->
              <div v-if="req.address" class="flex items-start gap-2.5 bg-gray-50/70 rounded-xl px-4 py-3">
                <MapPinIcon class="h-4 w-4 text-gray-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">Ubicación</p>
                  <p class="text-sm text-gray-800">{{ req.address }}{{ req.city ? `, ${req.city}` : '' }}</p>
                </div>
              </div>

              <!-- Descripción del cliente -->
              <div v-if="req.description" class="flex items-start gap-2.5 bg-blue-50/60 ring-1 ring-blue-100/80 rounded-xl px-4 py-3">
                <ChatBubbleLeftIcon class="h-4 w-4 text-blue-400 flex-shrink-0 mt-0.5" />
                <div class="min-w-0">
                  <p class="text-[10px] font-semibold text-blue-500 uppercase tracking-wider mb-0.5">Descripción del cliente</p>
                  <p class="text-sm text-gray-700 italic leading-relaxed">"{{ req.description }}"</p>
                </div>
              </div>

              <ServiceRequestItemsList
                :items="req.items"
                :media-url="mediaUrl"
                :media-load-failed="mediaLoadFailed"
                @open-lightbox="openLightbox"
              />

              <!-- Datos de contacto (solo proveedor) -->
              <div v-if="isProvider" class="border border-gray-100 rounded-xl p-4">
                <p class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2.5">Cliente</p>
                <div class="space-y-2">
                  <div class="flex items-center gap-2.5">
                    <UserIcon class="h-3.5 w-3.5 text-gray-400" />
                    <span class="text-sm text-gray-900 font-medium">{{ req.clientName }}</span>
                  </div>
                  <p v-if="req.contactHidden" class="text-xs text-gray-500">
                    Coordina con el cliente por el chat de la solicitud. Sus datos de contacto no se comparten.
                  </p>
                  <div v-if="req.clientPhone" class="flex items-center gap-2.5">
                    <PhoneIcon class="h-3.5 w-3.5 text-gray-400" />
                    <a :href="`tel:${req.clientPhone}`" class="text-sm text-blue-600 hover:underline font-medium">{{ req.clientPhone }}</a>
                  </div>
                  <div v-if="req.clientEmail" class="flex items-center gap-2.5">
                    <EnvelopeIcon class="h-3.5 w-3.5 text-gray-400" />
                    <a :href="`mailto:${req.clientEmail}`" class="text-sm text-blue-600 hover:underline">{{ req.clientEmail }}</a>
                  </div>
                </div>
              </div>

              <ServiceRequestTimeline
                :status="req.status"
                :created-at="req.createdAt"
                :status-updated-at="req.statusUpdatedAt"
                :is-provider="isProvider"
                :escrow-status="req.escrowStatus"
                :format-date-time="formatDateTime"
                :time-ago="timeAgo"
              />

              <div v-if="req.statusHistory?.length" class="rounded-xl border border-gray-100 p-4 space-y-2">
                <p class="text-[10px] font-semibold uppercase tracking-wider text-gray-400">Historial de estados</p>
                <div v-for="entry in req.statusHistory" :key="entry.id" class="flex items-start gap-2 border-l-2 border-blue-200 pl-3 py-1">
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-semibold text-gray-800">{{ statusLabel(entry.newStatus) }}</p>
                    <p v-if="entry.reason" class="text-xs text-gray-500">{{ entry.reason }}</p>
                    <p class="text-[10px] text-gray-400">{{ entry.changedBy === currentUserId ? 'Tú' : entry.changedBy ? 'Otra parte' : 'Sistema' }} · {{ formatDateTime(entry.createdAt) }}</p>
                  </div>
                </div>
              </div>

              <div v-if="req.etaHistory?.length" class="rounded-xl border border-indigo-100 p-4 space-y-2">
                <p class="text-[10px] font-semibold uppercase tracking-wider text-indigo-500">Cambios del cronograma</p>
                <div v-for="entry in req.etaHistory" :key="entry.id" class="border-l-2 border-indigo-200 pl-3 py-1">
                  <p class="text-xs text-gray-700">
                    Inicio: {{ entry.previousEstimatedStartAt ? formatDateTime(entry.previousEstimatedStartAt) : 'Sin definir' }}
                    → {{ entry.newEstimatedStartAt ? formatDateTime(entry.newEstimatedStartAt) : 'Sin definir' }}
                  </p>
                  <p class="text-xs text-gray-700">
                    Entrega: {{ entry.previousEstimatedCompletionAt ? formatDateTime(entry.previousEstimatedCompletionAt) : 'Sin definir' }}
                    → {{ entry.newEstimatedCompletionAt ? formatDateTime(entry.newEstimatedCompletionAt) : 'Sin definir' }}
                  </p>
                  <p v-if="entry.reason" class="text-xs text-gray-500">{{ entry.reason }}</p>
                  <p class="text-[10px] text-gray-400">{{ entry.changedBy === currentUserId ? 'Tú' : entry.changedBy ? 'Otra parte' : 'Sistema' }} · {{ formatDateTime(entry.createdAt) }}</p>
                </div>
              </div>

              <ServiceRequestNotesEditor
                :request-id="req.id"
                :is-provider="isProvider"
                :provider-notes="req.providerNotes"
                :price="req.price"
                :price-unit="req.priceUnit"
                :price-editable="priceEditable"
                :suggested-price="req.suggestedPrice"
                :suggested-price-based-on="req.suggestedPriceBasedOn"
                :format-price="formatPrice"
                @updated="onNotesUpdated"
                @error="actionError = $event"
              />

              <!-- Ítems adicionales y aumento de precio: sección separada de "Observaciones" a
                   propósito — una nota informal no mueve dinero, una propuesta sí, y requiere
                   aprobación explícita del cliente antes de tocar el escrow. -->
              <ServiceRequestPriceProposal
                ref="priceProposalRef"
                :request-id="req.id"
                :is-provider="isProvider"
                :status="req.status"
                :price="req.price"
                :format-price="formatPrice"
                @approved="onProposalApproved"
                @error="actionError = $event"
              />

              <ServiceRequestChat
                :request-id="req.id"
                :active="show"
                :current-user-id="currentUserId"
                :contact-name="isProvider ? req.clientName : req.providerName"
                :is-provider="isProvider"
                :time-ago="timeAgo"
              />

            </div>
          </div>

          <!-- Error de acción -->
          <div v-if="actionError" class="mx-4 mb-2 mt-0 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 border border-red-100">
            <XCircleIcon class="h-3.5 w-3.5 flex-shrink-0" />
            <span class="flex-1">{{ actionError }}</span>
            <button class="ml-1 text-red-400 hover:text-red-600" @click="clearError"><XMarkIcon class="h-3.5 w-3.5" /></button>
          </div>

          <!-- Footer acciones — proveedor: una acción principal, el resto secundarias -->
          <div v-if="isProvider && nextActions.length > 0" class="p-4 border-t border-gray-100 bg-gray-50 space-y-3">
            <div class="flex flex-wrap items-center gap-2">
              <button
                v-if="primaryAction"
                :disabled="updating"
                class="flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-bold text-white shadow-sm disabled:opacity-50 flex-1 sm:flex-none"
                :class="primaryAction.class"
                @click="onAction(primaryAction.status)"
              >
                <component :is="primaryAction.icon" class="h-4 w-4" />
                {{ primaryAction.label }}
              </button>
              <button
                v-else-if="canMarkDone"
                :disabled="markingDone"
                class="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 flex-1 sm:flex-none"
                @click="markDone"
              >
                <CheckCircleIcon class="h-4 w-4" />
                {{ markingDone ? 'Guardando…' : 'Declarar trabajo terminado' }}
              </button>
              <button
                v-for="action in secondaryActions"
                :key="action.status"
                :disabled="updating"
                class="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-white ring-1 ring-gray-200 hover:bg-gray-100 disabled:opacity-50"
                :class="action.status === 'REJECTED' ? 'text-red-600 ring-red-200 hover:bg-red-50' : 'text-gray-700'"
                @click="onAction(action.status)"
              >
                <component :is="action.icon" class="h-4 w-4 text-gray-400" :class="action.status === 'REJECTED' && 'text-red-400'" />
                {{ action.label }}
              </button>
            </div>
            <button
              v-if="primaryAction && canMarkDone"
              :disabled="markingDone"
              class="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 disabled:opacity-50"
              @click="markDone"
            >
              <CheckCircleIcon class="h-4 w-4" />
              {{ markingDone ? 'Guardando…' : 'Ya terminé: declarar trabajo terminado' }}
            </button>
          </div>

          <!-- Footer estado completado — proveedor -->
          <div v-else-if="isProvider && req.status === 'CLOSED'" class="p-4 border-t border-gray-100 bg-green-50">
            <div class="flex items-center gap-2">
              <CheckCircleIcon class="h-4 w-4 text-green-600 flex-shrink-0" />
              <p class="text-xs text-green-700 font-medium">Servicio completado. Puedes dejar observaciones finales si lo deseas.</p>
            </div>
          </div>

          <!-- Footer esperando confirmación del cliente — proveedor (CONTACTED) -->
          <div v-else-if="isProvider && ['CONTACTED', 'SCHEDULED', 'PREPARING', 'ON_THE_WAY', 'IN_PROGRESS', 'PAUSED', 'AWAITING_DELIVERY', 'COMPLETION_PENDING'].includes(req.status)" class="p-4 border-t border-gray-100 bg-blue-50">
            <div class="flex items-center justify-between gap-3 flex-wrap">
              <div class="flex items-start gap-2">
                <InformationCircleIcon class="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />
                <p v-if="req.providerCompletedAt" class="text-xs text-blue-700">
                  Declaraste el trabajo terminado. {{ req.requesterCompletedAt ? 'Ambas partes confirmaron; el servicio se está cerrando.' : `Esperando confirmación del cliente hasta ${autoCloseAt}.` }}
                </p>
                <p v-else-if="req.escrowStatus === 'PENDING_FUNDS'" class="text-xs text-blue-700">
                  Espera a que el cliente pague la garantía antes de hacer el trabajo.
                </p>
                <p v-else class="text-xs text-blue-700">
                  Actualiza el estado durante el trabajo y declara la finalización cuando hayas terminado. La confirmación del cliente también es necesaria.
                </p>
              </div>
              <button
                v-if="!req.providerCompletedAt && !['PENDING_FUNDS', 'DISPUTED'].includes(req.escrowStatus ?? 'NONE')"
                :disabled="markingDone"
                class="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 flex-shrink-0"
                @click="markDone"
              >
                <CheckCircleIcon class="h-4 w-4" />
                {{ markingDone ? 'Guardando…' : 'Marcar como terminado' }}
              </button>
            </div>
          </div>

          <!-- Footer estado rechazado — proveedor -->
          <div v-else-if="isProvider && req.status === 'REJECTED'" class="p-4 border-t border-gray-100 bg-red-50">
            <div class="flex items-center gap-2">
              <XCircleIcon class="h-4 w-4 text-red-600 flex-shrink-0" />
              <p class="text-xs text-red-700 font-medium">Rechazaste esta solicitud.<template v-if="endReason"> Motivo: {{ endReason }}</template></p>
            </div>
          </div>

          <!-- Footer — cliente: confirmar finalización -->
          <div v-else-if="!isProvider && ['CONTACTED', 'SCHEDULED', 'PREPARING', 'ON_THE_WAY', 'IN_PROGRESS', 'PAUSED', 'AWAITING_DELIVERY', 'COMPLETION_PENDING'].includes(req.status)" class="p-4 border-t border-gray-100 bg-blue-50">
            <div class="flex items-center justify-between gap-3 flex-wrap">
              <div class="flex items-start gap-2">
                <InformationCircleIcon class="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />
                <p v-if="req.requesterCompletedAt" class="text-xs text-blue-700">
                  Ya declaraste que recibiste el servicio. {{ req.providerCompletedAt ? 'El prestador también confirmó; se está cerrando.' : `Esperando la confirmación del prestador hasta ${autoCloseAt}.` }}
                </p>
                <p v-else-if="req.providerCompletedAt" class="text-xs text-blue-700">
                  {{ req.providerName }} declaró que terminó el trabajo. Confirma la recepción o reporta un problema antes del <strong>{{ autoCloseAt }}</strong>.
                </p>
                <p v-else class="text-xs text-blue-700">
                  El servicio está en seguimiento. Cuando recibas el trabajo, confirma la recepción; el prestador también deberá declarar que terminó.
                </p>
              </div>
              <button
                v-if="canPayDirect"
                class="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-white text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50 flex-shrink-0"
                @click="showPayModal = true"
              >
                <BanknotesIcon class="h-4 w-4" />
                Pagar al proveedor
              </button>
              <button
                v-if="!req.requesterCompletedAt"
                :disabled="confirming"
                class="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 flex-shrink-0"
                @click="confirmCompletion"
              >
                <CheckCircleIcon class="h-4 w-4" />
                {{ confirming ? 'Guardando…' : 'Confirmar recibido' }}
              </button>
            </div>
          </div>

          <!-- Footer — cliente (solo lectura / cancelar, PENDING/SEEN/CANCELLED) -->
          <div v-else-if="!isProvider" class="p-4 border-t border-gray-100 bg-blue-50">
            <div class="flex items-center justify-between gap-3 flex-wrap">
              <div class="flex items-start gap-2">
                <InformationCircleIcon class="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />
                <p class="text-xs text-blue-700">
                  <template v-if="req.status === 'PENDING'">Tu solicitud está en espera de respuesta del proveedor.</template>
                  <template v-else-if="req.status === 'SEEN'">El proveedor ya vio tu solicitud y pronto se pondrá en contacto.</template>
                  <template v-else-if="req.status === 'CANCELLED'">Cancelaste esta solicitud.</template>
                  <template v-else-if="req.status === 'REJECTED'">El proveedor no podrá atender esta solicitud. Puedes buscar otro proveedor.</template>
                  <template v-else>Este servicio fue cerrado/completado. Ya puedes dejar una reseña verificada en el perfil del proveedor.</template>
                  <template v-if="endReason && ['CANCELLED', 'REJECTED'].includes(req.status)"><br /><strong>Motivo:</strong> {{ endReason }}</template>
                </p>
              </div>
              <NuxtLink
                v-if="req.status === 'CLOSED' && req.providerUsername"
                :to="`/p/${req.providerUsername}?review=1`"
                class="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-amber-500 text-white hover:bg-amber-600 flex-shrink-0"
              >
                ★ Calificar al prestador
              </NuxtLink>
              <NuxtLink
                v-if="req.status === 'CLOSED' && req.serviceId"
                :to="`/search?tab=servicios&service=${req.serviceId}`"
                class="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-white text-blue-700 ring-1 ring-blue-200 hover:bg-blue-50 flex-shrink-0"
              >
                Volver a contratar
              </NuxtLink>
              <button
                v-if="canCancel"
                class="text-xs font-semibold text-gray-500 hover:text-red-600 flex-shrink-0"
                @click="clientCancel"
              >
                Cancelar solicitud
              </button>
            </div>
          </div>

          <!-- Cancelar de común acuerdo (cliente o proveedor, sin garantía) -->
          <div v-if="canMutualCancel" class="px-4 pb-1 text-center">
            <button class="text-xs text-gray-500 hover:text-red-600 font-semibold" @click="mutualCancel">
              Cancelar este trato
            </button>
          </div>

          <!-- Reportar problema (cliente) -->
          <div v-if="!isProvider && !['CANCELLED', 'REJECTED'].includes(req.status)" class="px-4 pb-3 text-center">
            <button class="text-xs text-gray-400 hover:text-red-500 font-medium" @click="showReportModal = true">
              ¿Tuviste un problema con esta solicitud? Reportarlo
            </button>
          </div>

        </div>
      </div>
    </Transition>
  </Teleport>

  <MediaLightbox
    :show="lightbox"
    :media="lightboxMedia"
    :index="lightboxIndex"
    :media-url="mediaUrl"
    @close="closeLightbox"
    @prev="lightboxPrev"
    @next="lightboxNext"
    @select="lightboxIndex = $event"
  />

  <ReportProblemModal v-model="showReportModal" entity-type="SERVICE_REQUEST" :entity-id="req.id" />
  <LeadFeeAcceptModal
    v-if="showLeadFee"
    v-model="showLeadFee"
    :request-id="req.id"
    @accepted="onLeadFeeAccepted"
  />
  <EscrowFundingModal
    v-if="showEscrowFunding"
    :request-id="req.id"
    @close="showEscrowFunding = false"
    @held="onEscrowHeld"
  />
  <PayToSellerModal
    :show="showPayModal"
    source-type="SERVICE_REQUEST"
    :source-id="req.id"
    :seller-name="req.providerName"
    @close="showPayModal = false"
  />
</template>

<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import {
  XMarkIcon,
  MapPinIcon,
  PhoneIcon,
  EnvelopeIcon,
  UserIcon,
  ChatBubbleLeftIcon,
  PhoneArrowUpRightIcon,
  CheckCircleIcon,
  InformationCircleIcon,
  XCircleIcon,
  ShieldCheckIcon,
  ExclamationTriangleIcon,
  ArrowUturnLeftIcon,
  BanknotesIcon,
  CalendarIcon,
  WrenchScrewdriverIcon,
  TruckIcon,
  PauseIcon,
  PlayIcon,
  CubeIcon,
} from '@heroicons/vue/24/outline'
import { useApi } from '~/composables/core/useApi'
import { useConfirm } from '~/composables/ui/useConfirm'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useAuth } from '~/composables/auth/useAuth'
import { useExchangeRates } from '~/composables/wallets/useExchangeRates'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import ReportProblemModal from '~/components/modals/ReportProblemModal.vue'
import PayToSellerModal from '~/components/payments/PayToSellerModal.vue'
import EscrowFundingModal from '~/components/payments/EscrowFundingModal.vue'
import MediaLightbox, { type MediaEntry } from '~/components/modals/service-request/MediaLightbox.vue'
import ServiceRequestTimeline from '~/components/modals/service-request/ServiceRequestTimeline.vue'
import ServiceRequestChat from '~/components/modals/service-request/ServiceRequestChat.vue'
import { useDateFormat } from '~/composables/core/useDateFormat'
import ServiceRequestNotesEditor from '~/components/modals/service-request/ServiceRequestNotesEditor.vue'
import ServiceRequestPriceProposal from '~/components/modals/service-request/ServiceRequestPriceProposal.vue'
import ServiceRequestItemsList from '~/components/modals/service-request/ServiceRequestItemsList.vue'
import LeadFeeAcceptModal from '~/components/modals/service-request/LeadFeeAcceptModal.vue'
import type { ServiceRequestPriceChangeProposal } from '~/composables/services/useServiceRequestPriceProposals'
import {
  type ServiceRequestStatus,
  SERVICE_REQUEST_STATUS_LABELS,
  SERVICE_REQUEST_STATUS_CLASSES,
  SERVICE_REQUEST_STATUS_ICONS,
} from '~/config/serviceRequestStatus.config'
import { useFeatures } from '~/composables/core/useFeatures'

const { features } = useFeatures()

interface ServiceRequestItem {
  id: string
  fields: Record<string, string>
  notes?: string
  photos: string[]
  videos: string[]
}

interface ServiceRequest {
  id: string
  serviceId?: string
  serviceName: string
  providerName: string
  providerUsername?: string | null
  modality: string
  preferredDate: string
  address?: string
  city?: string
  clientName: string
  clientPhone: string | null
  clientEmail?: string | null
  contactHidden?: boolean
  description?: string
  price?: number
  priceUnit?: string
  priceQuotedAt?: string | null
  providerNotes?: string
  status: ServiceRequestStatus
  createdAt: string
  statusUpdatedAt?: string
  items?: ServiceRequestItem[]
  suggestedPrice?: number | null
  suggestedPriceBasedOn?: number
  platformFeeRate?: number | null
  platformFeeAmount?: number | null
  platformFeePayer?: 'CLIENT' | 'PROVIDER' | null
  escrowStatus?: 'NONE' | 'HELD' | 'PENDING_FUNDS' | 'RELEASED' | 'REFUNDED' | 'DISPUTED'
  providerCompletedAt?: string | null
  requesterCompletedAt?: string | null
  completionDeadlineAt?: string | null
  estimatedStartAt?: string | null
  estimatedCompletionAt?: string | null
  statusHistory?: Array<{ id: string; previousStatus?: string | null; newStatus: string; changedBy?: string | null; reason?: string | null; createdAt: string }>
  etaHistory?: Array<{ id: string; previousEstimatedStartAt?: string | null; newEstimatedStartAt?: string | null; previousEstimatedCompletionAt?: string | null; newEstimatedCompletionAt?: string | null; reason?: string | null; changedBy?: string | null; createdAt: string }>
  escrowAmount?: number | null
  escrowHeldAt?: string | null
  providerAvatar?: string | null
  clientAvatar?: string | null
}

const props = defineProps<{ show: boolean; req: ServiceRequest; isProvider: boolean }>()
const emit = defineEmits<{ close: []; updated: [ServiceRequest] }>()

const { defaultRate, formatConversion, fetchRates } = useExchangeRates()
const { getAssetUrl } = useAssetUrl()
const { user: currentUser } = useAuth()
const currentUserId = computed(() => currentUser.value?.id ?? '')

const etaStartInput = ref('')
const etaCompletionInput = ref('')
const etaReason = ref('')
const savingEta = ref(false)

function toDateTimeLocal(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}
watch(() => props.req.estimatedStartAt, value => { etaStartInput.value = toDateTimeLocal(value) }, { immediate: true })
watch(() => props.req.estimatedCompletionAt, value => { etaCompletionInput.value = toDateTimeLocal(value) }, { immediate: true })

async function saveEta() {
  if (savingEta.value) return
  savingEta.value = true
  clearError()
  try {
    const { patch } = useApi()
    const updated = await patch<ServiceRequest>(`/services/requests/${props.req.id}`, {
      estimatedStartAt: etaStartInput.value ? new Date(etaStartInput.value).toISOString() : null,
      estimatedCompletionAt: etaCompletionInput.value ? new Date(etaCompletionInput.value).toISOString() : null,
      etaReason: etaReason.value.trim() || undefined,
    })
    emit('updated', { ...props.req, ...updated })
    etaReason.value = ''
  } catch (e: any) {
    actionError.value = getApiErrorMessage(e, 'No se pudo actualizar el cronograma')
  } finally {
    savingEta.value = false
  }
}

function statusLabel(status: string) {
  return SERVICE_REQUEST_STATUS_LABELS[status as ServiceRequestStatus] ?? status
}

const contactAvatarUrl = computed(() =>
  getAssetUrl(props.isProvider ? props.req.clientAvatar : props.req.providerAvatar, { width: 160 })
)

// Media de la solicitud (fotos/videos) es privada: se sirve solo tras auth vía
// /services/requests/media/:filename. Se descarga como blob y se expone como
// object URL local; las URLs se revocan al cambiar de solicitud o desmontar.
// loadGeneration evita que una carga anterior (más lenta) sobreescriba los
// resultados de una carga más reciente cuando el usuario cambia de solicitud.
const mediaBlobUrls = ref<Record<string, string>>({})
const mediaLoadFailed = ref<Record<string, boolean>>({})
let loadGeneration = 0

function filenameFromPath(path: string) {
  return path.split('/').pop() ?? path
}

function mediaUrl(path: string): string | undefined {
  return mediaBlobUrls.value[path]
}

function revokeMediaBlobUrls() {
  for (const url of Object.values(mediaBlobUrls.value) as string[]) URL.revokeObjectURL(url)
  mediaBlobUrls.value = {}
  mediaLoadFailed.value = {}
}

const { get: apiGet } = useApi()

async function loadRequestMedia() {
  const gen = ++loadGeneration
  revokeMediaBlobUrls()
  const paths: string[] = (props.req.items ?? []).flatMap((item: ServiceRequestItem) => [...(item.photos ?? []), ...(item.videos ?? [])])
  await Promise.all(
    paths.map(async (path: string) => {
      try {
        const blob = await apiGet<Blob>(`/services/requests/media/${filenameFromPath(path)}`, { parseAs: 'blob' })
        // Discard results from a superseded load
        if (gen !== loadGeneration) { URL.revokeObjectURL(URL.createObjectURL(blob)); return }
        mediaBlobUrls.value[path] = URL.createObjectURL(blob)
      } catch {
        if (gen === loadGeneration) mediaLoadFailed.value[path] = true
      }
    })
  )
}

const actionError = ref<string | null>(null)
function clearError() { actionError.value = null }

watch(() => props.req.id, () => { loadRequestMedia(); actionError.value = null }, { immediate: true })
watch(() => props.show, (visible) => { if (!visible) actionError.value = null })
onBeforeUnmount(revokeMediaBlobUrls)

// Propuestas de precio: se cargan al abrir el modal (la sección misma consulta bajo demanda)
// Mismas reglas que el backend: cotiza libre antes de aceptar; aceptada, el
// precio se fija una vez; después solo cambia por propuesta del cliente.
const priceEditable = computed(() => {
  const r = props.req
  if ((r.escrowStatus ?? 'NONE') !== 'NONE') return false
  if (['PENDING', 'SEEN'].includes(r.status)) return true
  return r.status === 'CONTACTED' && !r.priceQuotedAt
})
const { formatPreferredDate } = useDateFormat()
const priceProposalRef = ref<InstanceType<typeof ServiceRequestPriceProposal> | null>(null)
watch(() => props.show, (visible) => {
  if (visible) priceProposalRef.value?.loadProposals()
}, { immediate: true })

// Lightbox/carrusel: visualización inline de fotos+videos de un ítem, sin abrir pestaña externa
const lightbox = ref(false)
const lightboxMedia = ref<MediaEntry[]>([])
const lightboxIndex = ref(0)

function openLightbox(item: ServiceRequestItem, index: number) {
  lightboxMedia.value = [
    ...(item.photos ?? []).map((path): MediaEntry => ({ type: 'photo', path })),
    ...(item.videos ?? []).map((path): MediaEntry => ({ type: 'video', path })),
  ]
  lightboxIndex.value = index
  lightbox.value = true
}
function closeLightbox() {
  lightbox.value = false
}
function lightboxPrev() {
  lightboxIndex.value = (lightboxIndex.value - 1 + lightboxMedia.value.length) % lightboxMedia.value.length
}
function lightboxNext() {
  lightboxIndex.value = (lightboxIndex.value + 1) % lightboxMedia.value.length
}

const STATUS_LABELS = SERVICE_REQUEST_STATUS_LABELS
const STATUS_CLASSES = SERVICE_REQUEST_STATUS_CLASSES
const STATUS_ICONS = SERVICE_REQUEST_STATUS_ICONS

const MODALITY_LABELS: Record<string, string> = {
  IN_PERSON: '📍 Presencial', REMOTE: '💻 Remoto', ANY: '🤝 Cualquiera',
}

const ESCROW_LABELS: Record<string, string> = {
  HELD: 'Garantía retenida',
  PENDING_FUNDS: 'Garantía por pagar',
  DISPUTED: 'Garantía en disputa',
  RELEASED: 'Garantía liberada',
  REFUNDED: 'Garantía reembolsada',
}
const ESCROW_ICONS: Record<string, unknown> = {
  HELD: ShieldCheckIcon,
  PENDING_FUNDS: ExclamationTriangleIcon,
  DISPUTED: ExclamationTriangleIcon,
  RELEASED: CheckCircleIcon,
  REFUNDED: ArrowUturnLeftIcon,
}
const ESCROW_CLASSES: Record<string, string> = {
  HELD: 'bg-emerald-50 border-emerald-100 text-emerald-800',
  PENDING_FUNDS: 'bg-amber-50 border-amber-100 text-amber-800',
  DISPUTED: 'bg-red-50 border-red-100 text-red-800',
  RELEASED: 'bg-emerald-50 border-emerald-100 text-emerald-800',
  REFUNDED: 'bg-gray-50 border-gray-200 text-gray-700',
}
// Plazo para pagar la garantía inicial (backend: GUARANTEE_PAYMENT_WINDOW_MS,
// contado desde que el proveedor fijó el precio). Con escrowHeldAt la garantía
// original ya está retenida y lo pendiente es un aumento: si no se paga, el
// aumento caduca pero la solicitud NO se cancela, así que no se muestra.
const guaranteeDeadline = computed(() => {
  const since = props.req.statusUpdatedAt ?? props.req.createdAt
  if (props.req.escrowStatus !== 'PENDING_FUNDS' || props.req.escrowHeldAt || !since) return ''
  return new Date(new Date(since).getTime() + 72 * 3600 * 1000).toLocaleString('es-VE', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Caracas',
  })
})
const escrowDescription = computed(() => {
  const isProvider = props.isProvider
  switch (props.req.escrowStatus) {
    case 'HELD':
      return isProvider
        ? 'La plataforma retiene el pago del cliente y te lo pagará al confirmar la finalización.'
        : 'La plataforma retiene tu pago como garantía. Se le paga al proveedor cuando confirmes que el servicio se completó.'
    case 'PENDING_FUNDS':
      return isProvider
        ? `El cliente todavía no paga la garantía a la plataforma. Te avisaremos cuando quede retenida.${guaranteeDeadline.value ? ` Si no la paga antes del ${guaranteeDeadline.value}, la solicitud se cancela.` : ''}`
        : `Paga la garantía a una cuenta de la plataforma y reporta la referencia: queda protegida hasta que confirmes el servicio.${guaranteeDeadline.value ? ` Si no la pagas antes del ${guaranteeDeadline.value}, la solicitud se cancela.` : ''}`
    case 'DISPUTED':
      return 'Hay una disputa abierta: la garantía queda congelada hasta que soporte la resuelva.'
    case 'RELEASED':
      return isProvider
        ? 'La garantía ya fue liberada a tu billetera; puedes retirarla a tu banco.'
        : 'La garantía fue liberada al proveedor.'
    case 'REFUNDED':
      return isProvider
        ? 'La garantía fue reembolsada al cliente.'
        : 'La garantía fue reembolsada a tu billetera; puedes retirarla a tu banco.'
    default:
      return ''
  }
})

const showEscrowFunding = ref(false)
function onEscrowHeld() {
  emit('updated', { ...props.req, escrowStatus: 'HELD' })
}

if (!defaultRate.value) fetchRates(false, true)

const contactInitial = computed(() =>
  (props.isProvider ? props.req.clientName : props.req.providerName)[0]?.toUpperCase() ?? '?'
)

const nextActions = computed(() => {
  if (!props.isProvider) return []
  if (props.req.status === 'PENDING' || props.req.status === 'SEEN') return [
    {
      status: 'CONTACTED',
      label: features.value.usageCredits ? 'Aceptar solicitud' : 'Aceptar solicitud',
      icon: PhoneArrowUpRightIcon,
      class: 'bg-blue-600 text-white hover:bg-blue-700',
    },
    { status: 'REJECTED', label: 'Rechazar', icon: XCircleIcon, class: 'bg-red-50 text-red-600 hover:bg-red-100' },
  ]
  const actions: Record<string, { status: string; label: string; icon: any; class: string }[]> = {
    CONTACTED: [
      { status: 'SCHEDULED', label: 'Programar', icon: CalendarIcon, class: 'bg-indigo-600 text-white hover:bg-indigo-700' },
      { status: 'PREPARING', label: 'Preparar', icon: WrenchScrewdriverIcon, class: 'bg-violet-600 text-white hover:bg-violet-700' },
      { status: 'IN_PROGRESS', label: 'Iniciar trabajo', icon: PlayIcon, class: 'bg-blue-600 text-white hover:bg-blue-700' },
    ],
    SCHEDULED: [
      { status: 'PREPARING', label: 'Preparar', icon: WrenchScrewdriverIcon, class: 'bg-violet-600 text-white hover:bg-violet-700' },
      { status: 'ON_THE_WAY', label: 'En camino', icon: TruckIcon, class: 'bg-cyan-600 text-white hover:bg-cyan-700' },
      { status: 'IN_PROGRESS', label: 'Iniciar trabajo', icon: PlayIcon, class: 'bg-blue-600 text-white hover:bg-blue-700' },
    ],
    PREPARING: [
      { status: 'SCHEDULED', label: 'Programar', icon: CalendarIcon, class: 'bg-indigo-600 text-white hover:bg-indigo-700' },
      { status: 'IN_PROGRESS', label: 'Iniciar trabajo', icon: PlayIcon, class: 'bg-blue-600 text-white hover:bg-blue-700' },
      { status: 'PAUSED', label: 'Pausar', icon: PauseIcon, class: 'bg-amber-600 text-white hover:bg-amber-700' },
    ],
    ON_THE_WAY: [
      { status: 'IN_PROGRESS', label: 'Iniciar trabajo', icon: PlayIcon, class: 'bg-blue-600 text-white hover:bg-blue-700' },
      { status: 'PAUSED', label: 'Pausar', icon: PauseIcon, class: 'bg-amber-600 text-white hover:bg-amber-700' },
    ],
    IN_PROGRESS: [
      { status: 'PAUSED', label: 'Pausar', icon: PauseIcon, class: 'bg-amber-600 text-white hover:bg-amber-700' },
      { status: 'AWAITING_DELIVERY', label: 'Pendiente de entrega', icon: CheckCircleIcon, class: 'bg-orange-600 text-white hover:bg-orange-700' },
    ],
    PAUSED: [
      { status: 'PREPARING', label: 'Reanudar preparación', icon: WrenchScrewdriverIcon, class: 'bg-violet-600 text-white hover:bg-violet-700' },
      { status: 'IN_PROGRESS', label: 'Reanudar trabajo', icon: PlayIcon, class: 'bg-blue-600 text-white hover:bg-blue-700' },
    ],
    AWAITING_DELIVERY: [
      { status: 'IN_PROGRESS', label: 'Continuar trabajo', icon: PlayIcon, class: 'bg-blue-600 text-white hover:bg-blue-700' },
    ],
  }
  return actions[props.req.status] ?? []
})

// Una sola acción destacada por estado; "Declarar terminado" manda cuando el trabajo ya corre.
const PRIMARY_BY_STATUS: Record<string, string> = {
  PENDING: 'CONTACTED', SEEN: 'CONTACTED', CONTACTED: 'IN_PROGRESS', SCHEDULED: 'IN_PROGRESS',
  PREPARING: 'IN_PROGRESS', ON_THE_WAY: 'IN_PROGRESS', PAUSED: 'IN_PROGRESS',
}
const canMarkDone = computed(
  () =>
    !props.req.providerCompletedAt &&
    !['PENDING_FUNDS', 'DISPUTED'].includes(props.req.escrowStatus ?? 'NONE') &&
    !['PENDING', 'SEEN', 'CLOSED', 'CANCELLED', 'REJECTED', 'COMPLETION_PENDING'].includes(props.req.status),
)
const primaryAction = computed(() => {
  const want = PRIMARY_BY_STATUS[props.req.status]
  return nextActions.value.find((a) => a.status === want) ?? null
})
const secondaryActions = computed(() => nextActions.value.filter((a) => a !== primaryAction.value))

function onNotesUpdated(providerNotes: string, backendResponse: Record<string, unknown>) {
  emit('updated', { ...props.req, providerNotes, ...backendResponse })
}

function onProposalApproved(proposal: ServiceRequestPriceChangeProposal) {
  emit('updated', {
    ...props.req,
    price: proposal.proposedPrice,
    escrowAmount: (props.req.escrowAmount ?? 0) + proposal.deltaAmount,
  })
}

// Cambio de estado
const updating = ref(false)

// Con créditos de uso, aceptar (CONTACTED) pasa por ver y aceptar el cargo
// por oportunidad; el backend rechaza el cambio directo.
const showLeadFee = ref(false)
const { confirm } = useConfirm()
function onAction(status: string) {
  if (status === 'REJECTED') {
    // Rechazar es definitivo y el cliente recibe un aviso: no se hace de un clic.
    confirm({
      title: 'Rechazar solicitud',
      message: `¿Rechazar la solicitud de ${props.req.clientName}? No se puede deshacer y el cliente será avisado para que busque otro proveedor.`,
      confirmText: 'Rechazar',
      variant: 'danger',
      reason: { label: 'Motivo del rechazo', placeholder: 'Ej.: no atiendo esa zona o fecha', maxLength: 300 },
      onConfirm: async (reason) => {
        await doStatusChange('REJECTED', reason)
        return actionError.value ?? undefined
      },
    })
    return
  }
  if (status === 'CONTACTED' && features.value.usageCredits) {
    clearError()
    showLeadFee.value = true
    return
  }
  if (status === 'PAUSED') {
    confirm({
      title: 'Pausar el trabajo',
      message: 'El cliente será avisado de la pausa.',
      confirmText: 'Pausar',
      variant: 'warning',
      reason: { label: 'Motivo de la pausa', placeholder: 'Ej.: espero un material, reprogramamos', maxLength: 300 },
      onConfirm: async (reason) => {
        await doStatusChange('PAUSED', reason)
        return actionError.value ?? undefined
      },
    })
    return
  }
  doStatusChange(status)
}
function onLeadFeeAccepted(updated: Record<string, unknown>) {
  emit('updated', { ...props.req, statusUpdatedAt: new Date().toISOString(), ...updated })
}

async function doStatusChange(status: string, reason?: string) {
  if (updating.value) return
  updating.value = true
  clearError()
  try {
    const { patch } = useApi()
    const updated = await patch<ServiceRequest>(`/services/requests/${props.req.id}`, reason ? { status, statusReason: reason } : { status })
    // La respuesta del backend (updated) ya trae el status y manda sobre el valor local.
    emit('updated', { ...props.req, statusUpdatedAt: new Date().toISOString(), ...updated })
  } catch (e: any) {
    actionError.value = getApiErrorMessage(e, 'Error al actualizar el estado')
  } finally {
    updating.value = false
  }
}

// Confirmación del cliente: marca la solicitud como CLOSED y habilita su reseña verificada
const confirming = ref(false)
// Pago directo al proveedor: con precio acordado y sin garantía interna
// (escrow) — mismas condiciones que ServiceRequestPaymentSourceResolver.
const showPayModal = ref(false)
const canPayDirect = computed(
  () => (props.req.escrowStatus ?? 'NONE') === 'NONE' && Number(props.req.price ?? 0) > 0,
)
const showReportModal = ref(false)

async function confirmCompletion() {
  if (confirming.value) return
  confirming.value = true
  clearError()
  try {
    const { patch } = useApi()
    const updated = await patch<ServiceRequest>(`/services/requests/${props.req.id}/confirm-completion`, {})
    emit('updated', { ...props.req, ...updated })
  } catch (e: any) {
    actionError.value = getApiErrorMessage(e, 'Error al confirmar la finalización')
  } finally {
    confirming.value = false
  }
}

// Disputa (solo con Pago Protegido): congela la garantía hasta que un
// SUPERADMIN decide. Sin garantía, el camino es "Reportar un problema".
interface ServiceRequestDispute {
  id: string
  status: 'OPEN' | 'RESOLVED'
  reason: string
  raisedByRole: 'PAYER' | 'PAYEE'
  createdAt: string
}
const dispute = ref<ServiceRequestDispute | null>(null)
const disputing = ref(false)
const disputeReason = ref('')
const openingDispute = ref(false)
const formatShortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es-VE', { day: '2-digit', month: 'short', timeZone: 'America/Caracas' })

async function loadDispute() {
  if (props.req.escrowStatus !== 'DISPUTED') {
    dispute.value = null
    return
  }
  try {
    const { get } = useApi()
    dispute.value = await get<ServiceRequestDispute | null>(`/services/requests/${props.req.id}/dispute`)
  } catch {
    dispute.value = null
  }
}
watch(() => [props.req.id, props.req.escrowStatus], loadDispute, { immediate: true })

async function openDispute() {
  if (openingDispute.value) return
  openingDispute.value = true
  clearError()
  try {
    const { patch } = useApi()
    await patch(`/services/requests/${props.req.id}/dispute`, { reason: disputeReason.value.trim() })
    disputing.value = false
    disputeReason.value = ''
    emit('updated', { ...props.req, escrowStatus: 'DISPUTED' })
  } catch (e: any) {
    actionError.value = getApiErrorMessage(e, 'No se pudo abrir la disputa')
  } finally {
    openingDispute.value = false
  }
}

// La ventana de revisión de AUTO_CLOSE_HOURS empieza con la primera declaración.
const AUTO_CLOSE_HOURS = 72
const markingDone = ref(false)
const autoCloseAt = computed(() => {
  const deadline = props.req.completionDeadlineAt ?? (props.req.providerCompletedAt ? new Date(new Date(props.req.providerCompletedAt).getTime() + AUTO_CLOSE_HOURS * 3600 * 1000).toISOString() : null)
  if (!deadline) return ''
  const at = new Date(deadline)
  return at.toLocaleString('es-VE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Caracas' })
})

async function markDone() {
  if (markingDone.value) return
  markingDone.value = true
  clearError()
  try {
    const { patch } = useApi()
    const updated = await patch<ServiceRequest>(`/services/requests/${props.req.id}/mark-done`, {})
    emit('updated', { ...props.req, ...updated })
  } catch (e: any) {
    actionError.value = getApiErrorMessage(e, 'No se pudo marcar como terminado')
  } finally {
    markingDone.value = false
  }
}

// Cancelación del cliente: solo disponible en PENDING/SEEN, con confirmación inline
const canCancel = computed(() => !props.isProvider && ['PENDING', 'SEEN'].includes(props.req.status))
// Motivo con el que la otra parte rechazó/canceló (último registro del historial).
const endReason = computed(() => {
  const ended = (props.req.statusHistory ?? [])
    .filter((h) => ['REJECTED', 'CANCELLED'].includes(h.newStatus))
    .sort((x, y) => new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime())
  return ended[0]?.reason || null
})
function clientCancel() {
  confirm({
    title: 'Cancelar solicitud',
    message: 'El proveedor será avisado y la solicitud se cerrará. No se puede deshacer.',
    confirmText: 'Sí, cancelar',
    variant: 'danger',
    reason: { label: 'Motivo de la cancelación', placeholder: 'Cuéntale al proveedor por qué cancelas', maxLength: 300 },
    onConfirm: async (reason) => {
      await cancelRequest(reason)
      return actionError.value ?? undefined
    },
  })
}
const cancelling = ref(false)

// Ya aceptada, sin garantía retenida y sin trabajo terminado, cualquiera de las
// dos partes puede salirse del trato (antes quedaba abierta para siempre).
const canMutualCancel = computed(
  () =>
    ['CONTACTED', 'SCHEDULED', 'PREPARING', 'PAUSED'].includes(props.req.status) &&
    (props.req.escrowStatus ?? 'NONE') === 'NONE' &&
    !props.req.providerCompletedAt,
)
function mutualCancel() {
  confirm({
    title: 'Cancelar el trato',
    message: props.isProvider
      ? `¿Cancelar este trabajo con ${props.req.clientName}? El cliente será avisado y la solicitud se cerrará.`
      : `¿Cancelar tu solicitud con ${props.req.providerName}? El proveedor será avisado y podrás pedir el servicio de nuevo.`,
    confirmText: 'Sí, cancelar',
    variant: 'danger',
    reason: { label: 'Motivo de la cancelación', placeholder: 'Cuéntale a la otra parte por qué cancelas', maxLength: 300 },
    onConfirm: async (reason) => {
      await cancelRequest(reason)
      return actionError.value ?? undefined
    },
  })
}

async function cancelRequest(reason?: string) {
  cancelling.value = true
  clearError()
  try {
    const { patch } = useApi()
    const updated = await patch<ServiceRequest>(`/services/requests/${props.req.id}/cancel`, reason ? { reason } : {})
    emit('updated', { ...props.req, ...updated, status: 'CANCELLED' })
  } catch (e: any) {
    actionError.value = getApiErrorMessage(e, 'Error al cancelar la solicitud')
  } finally {
    cancelling.value = false
  }
}

// Fecha preferida del cliente: siempre en hora de Caracas.
function formatDate(d: string) {
  return formatPreferredDate(d)
}
function formatDateTime(d: string) {
  return new Date(d).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
function formatPrice(p: number) {
  return new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0 }).format(p)
}
function timeAgo(date: string) {
  const diff = Date.now() - new Date(date).getTime()
  const sec = Math.floor(diff / 1000)
  if (sec < 10)    return 'hace un momento'
  if (sec < 60)    return `hace ${sec} segundo${sec !== 1 ? 's' : ''}`
  const min = Math.floor(sec / 60)
  if (min < 60)    return `hace ${min} minuto${min !== 1 ? 's' : ''}`
  const hrs = Math.floor(min / 60)
  if (hrs < 24)    return `hace ${hrs} hora${hrs !== 1 ? 's' : ''}`
  const days = Math.floor(hrs / 24)
  if (days < 7)    return `hace ${days} día${days !== 1 ? 's' : ''}`
  const weeks = Math.floor(days / 7)
  if (weeks < 4)   return `hace ${weeks} semana${weeks !== 1 ? 's' : ''}`
  const months = Math.floor(days / 30)
  if (months < 12) return `hace ${months} mes${months !== 1 ? 'es' : ''}`
  const years = Math.floor(days / 365)
  return `hace ${years} año${years !== 1 ? 's' : ''}`
}
</script>

<style scoped>
.modal-enter-active, .modal-leave-active { transition: opacity 0.2s ease; }
.modal-enter-from, .modal-leave-to { opacity: 0; }
</style>
