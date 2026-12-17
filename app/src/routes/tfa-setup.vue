<template>
	<public-view>
		<div class="header">
			<h1 class="type-title">{{ t('tfa_setup') }}</h1>
		</div>

		<form v-if="tfaEnabled === false && tfaGenerated === false && loading === false" @submit.prevent="generateTFA">
			<div class="title">
				{{ t('enter_password_to_enable_tfa') }}
			</div>
			<div>
				<v-input v-model="password" :nullable="false" type="password" :placeholder="t('password')" autofocus />

				<v-error v-if="error" :error="error" />
			</div>
			<v-button type="submit" :loading="loading">{{ t('next') }}</v-button>
		</form>

		<v-progress-circular v-else-if="loading === true" class="loader" indeterminate />

		<div v-show="tfaEnabled === false && tfaGenerated === true && loading === false">
			<form @submit.prevent="enable">
				<div class="title">
					{{ t('tfa_scan_code') }}
				</div>
				<div>
					<canvas :id="canvasID" class="qr" />
					<output class="secret selectable">{{ secret }}</output>
					<v-input ref="inputOTP" v-model="otp" type="text" :placeholder="t('otp')" :nullable="false" />
					<v-error v-if="error" :error="error" />
				</div>
				<v-button type="submit" :disabled="otp.length !== 6" @click="enable">{{ t('done') }}</v-button>
			</form>
		</div>

		<template #notice>
			<v-icon name="lock" left />
			{{ t('not_authenticated') }}
		</template>
	</public-view>
</template>

<script lang="ts">
import { useI18n } from 'vue-i18n';
import { defineComponent, nextTick, onMounted, ref, watch } from 'vue';
import { useTFASetup } from '@/composables/use-tfa-setup';
import { useSafeRedirect } from '@/composables/use-safe-redirect';
import { useAppStore } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { router } from '@/router';
import { User } from '@directus/types';

export default defineComponent({
	setup() {
		const { t } = useI18n();
		const appStore = useAppStore();
		const userStore = useUserStore();

		const { redirect, resolveRedirect } = useSafeRedirect();

		const inputOTP = ref<any>(null);

		onMounted(() => {
			if (appStore.authenticated === false) {
				router.push('/login');
			}

			// Validate redirect in the background
			if (router.currentRoute.value.query.redirect) {
				resolveRedirect(
					router.currentRoute.value.query.redirect as string,
					router.currentRoute.value.query.provider as string | undefined
				);
			}
		});

		const { generateTFA, enableTFA, loading, password, tfaEnabled, tfaGenerated, secret, otp, error, canvasID } =
			useTFASetup(false);

		watch(
			() => tfaGenerated.value,
			async (generated) => {
				if (generated) {
					await nextTick();
					(inputOTP.value.$el as HTMLElement).querySelector('input')!.focus();
				}
			}
		);

		return {
			t,
			generateTFA,
			enableTFA,
			loading,
			password,
			tfaEnabled,
			tfaGenerated,
			secret,
			otp,
			error,
			canvasID,
			enable,
			inputOTP,
		};

		async function enable() {
			await enableTFA();

			if (error.value === null) {
				const fallback = (userStore.currentUser as User)?.last_page || '/login';

				// If the redirect was validated as an absolute URL (public URL will be relative), navigate via window.location
				if (redirect.value && /^(https?:)?\/\//.test(redirect.value)) {
					window.location.href = redirect.value;
				} else {
					router.push(redirect.value ?? fallback);
				}
			} else {
				(inputOTP.value.$el as HTMLElement).querySelector('input')!.focus();
			}
		}
	},
});
</script>

<style lang="scss" scoped>
h1 {
	margin-bottom: 20px;
}

.v-input,
.v-notice,
.v-error {
	margin-bottom: 20px;
}

.title {
	margin-bottom: 10px;
	font-weight: 600;
}

.qr {
	display: block;
	margin: 0 auto;
}

.secret {
	display: block;
	margin: 0 auto 16px;
	color: var(--foreground-subdued);
	font-family: var(--family-monospace);
	letter-spacing: 2.6px;
	text-align: center;
}
</style>
