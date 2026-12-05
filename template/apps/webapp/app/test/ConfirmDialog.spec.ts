import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { stubNuxtAutoImports } from '~/test/stubNuxtAutoImports';
import AppButton from '../components/atoms/AppButton.vue';
import AppCard from '../components/atoms/AppCard.vue';
import AppHeading from '../components/atoms/AppHeading.vue';
import AppOverlay from '../components/atoms/AppOverlay.vue';
import AppStack from '../components/atoms/AppStack.vue';
import AppText from '../components/atoms/AppText.vue';
import ConfirmDialog from '../components/molecules/ConfirmDialog.vue';

/**
 * `Teleport` is stubbed so the dialog renders in place (`AppOverlay.spec.ts` says why), and
 * the atoms Nuxt would auto-import are registered by hand.
 */
const mountOptions = {
  global: {
    stubs: { teleport: true },
    components: { AppButton, AppCard, AppHeading, AppOverlay, AppStack, AppText },
  },
  props: { open: true, title: 'Delete this?', message: 'It cannot be undone.' },
};

describe('ConfirmDialog', () => {
  beforeEach(() => {
    stubNuxtAutoImports();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is an alert dialog named by its title and described by its message', () => {
    // A confirmation interrupts the user and asks for a decision: `alertdialog`, whose
    // accessible name and description are what a screen reader reads out when it opens.
    const wrapper = mount(ConfirmDialog, mountOptions);
    const dialog = wrapper.find('[role="alertdialog"]');
    expect(dialog.exists()).toBe(true);
    expect(dialog.attributes('aria-modal')).toBe('true');
    const titleId = dialog.attributes('aria-labelledby');
    const messageId = dialog.attributes('aria-describedby');
    expect(titleId).toBeTruthy();
    expect(messageId).toBeTruthy();
    expect(wrapper.find(`[id="${titleId}"]`).text()).toBe('Delete this?');
    expect(wrapper.find(`[id="${messageId}"]`).text()).toBe('It cannot be undone.');
  });

  it('gives two dialogs on one page different ids', () => {
    // Without this, a fixed id would make the second dialog read out the first one's title.
    // Both in one app, as on a page: `useId` is unique within an app, not across apps.
    const page = defineComponent({
      components: { ConfirmDialog },
      template: `
        <ConfirmDialog :open="true" title="First" message="One" />
        <ConfirmDialog :open="true" title="Second" message="Two" />
      `,
    });
    const wrapper = mount(page, { global: mountOptions.global });
    const ids = wrapper.findAll('[role="alertdialog"]').map((dialog) => dialog.attributes('aria-labelledby'));
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });
});
