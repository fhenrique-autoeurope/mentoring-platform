import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ErrorSummary from './ErrorSummary.vue'
import SkillsInput from './SkillsInput.vue'

describe('ErrorSummary', () => {
  it('renders nothing when there are no errors', () => {
    const wrapper = mount(ErrorSummary)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('shows the default title, a general message and one link per field error', () => {
    const wrapper = mount(ErrorSummary, {
      props: {
        general: 'Check the form.',
        items: [
          { field: 'name', message: 'Name is required.' },
          { field: 'email', message: 'Email is invalid.' },
        ],
      },
    })
    const alert = wrapper.find('[role="alert"]')
    expect(alert.exists()).toBe(true)
    expect(wrapper.find('#error-summary-title').text()).toBe('There is a problem')
    expect(wrapper.text()).toContain('Check the form.')
    const links = wrapper.findAll('a')
    expect(links.map((a) => a.text())).toEqual(['Name is required.', 'Email is invalid.'])
    expect(links.map((a) => a.attributes('href'))).toEqual(['#name', '#email'])
  })

  it('uses a custom title when given', () => {
    const wrapper = mount(ErrorSummary, { props: { title: 'Fix these', general: 'Oops' } })
    expect(wrapper.find('#error-summary-title').text()).toBe('Fix these')
  })

  it('moves focus to the field and scrolls it into view when a link is clicked', async () => {
    const input = document.createElement('input')
    input.id = 'email'
    document.body.appendChild(input)
    input.scrollIntoView = vi.fn()

    const wrapper = mount(ErrorSummary, {
      props: { items: [{ field: 'email', message: 'Email is invalid.' }] },
    })
    await wrapper.find('a').trigger('click')

    expect(document.activeElement).toBe(input)
    expect(input.scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
    input.remove()
    wrapper.unmount()
  })

  it('ignores a link click when the field is not on the page', async () => {
    const wrapper = mount(ErrorSummary, {
      props: { items: [{ field: 'missing', message: 'Gone.' }] },
    })
    await expect(wrapper.find('a').trigger('click')).resolves.not.toThrow()
  })

  it('focuses the alert box through the exposed focus() method', async () => {
    const wrapper = mount(ErrorSummary, {
      props: { general: 'Try again.' },
      attachTo: document.body,
    })
    await wrapper.vm.focus()
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.find('[role="alert"]').element)
    wrapper.unmount()
  })
})

describe('SkillsInput', () => {
  function mountSkills(modelValue = [], props = {}) {
    return mount(SkillsInput, {
      props: { modelValue, ...props },
      attrs: { id: 'skills' },
    })
  }

  it('shows the count hint and chips for existing skills', () => {
    const wrapper = mountSkills(['vue', 'laravel'], { max: 5 })
    expect(wrapper.find('.field__hint').text()).toBe('2 of 5 skills. Press Enter to add.')
    const chips = wrapper.findAll('.chip span').map((s) => s.text())
    expect(chips).toEqual(['vue', 'laravel'])
    expect(wrapper.find('input').attributes('id')).toBe('skills')
  })

  it('disables Add until something is typed', async () => {
    const wrapper = mountSkills()
    const add = wrapper.find('button.btn')
    expect(add.attributes('disabled')).toBeDefined()
    await wrapper.find('input').setValue('  ')
    expect(add.attributes('disabled')).toBeDefined()
    await wrapper.find('input').setValue('Vue')
    expect(add.attributes('disabled')).toBeUndefined()
  })

  it('adds a normalised skill on Enter and clears the draft', async () => {
    const wrapper = mountSkills(['laravel'])
    const input = wrapper.find('input')
    await input.setValue('  Career   Growth ')
    await input.trigger('keydown', { key: 'Enter' })

    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted.at(-1)[0]).toEqual(['laravel', 'career growth'])
    expect(input.element.value).toBe('')
    expect(wrapper.find('[aria-live="polite"]').text()).toBe('Added career growth.')
  })

  it('adds a skill on comma and on the Add button', async () => {
    const wrapper = mountSkills()
    const input = wrapper.find('input')

    await input.setValue('vue')
    await input.trigger('keydown', { key: ',' })
    expect(wrapper.emitted('update:modelValue').at(-1)[0]).toEqual(['vue'])

    await input.setValue('node')
    await wrapper.find('button.btn').trigger('click')
    // No parent v-model here, so defineModel keeps the list locally and appends.
    expect(wrapper.emitted('update:modelValue').at(-1)[0]).toEqual(['vue', 'node'])
  })

  it('ignores other keys', async () => {
    const wrapper = mountSkills()
    await wrapper.find('input').setValue('vue')
    await wrapper.find('input').trigger('keydown', { key: 'a' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('reports a duplicate skill and clears the draft without adding', async () => {
    const wrapper = mountSkills(['vue'])
    await wrapper.find('input').setValue('VUE')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.find('[aria-live="polite"]').text()).toBe('"vue" is already in your list.')
    expect(wrapper.find('input').element.value).toBe('')
  })

  it('refuses a skill longer than maxLength and keeps the draft', async () => {
    const wrapper = mountSkills([], { maxLength: 5 })
    await wrapper.find('input').setValue('laravel-x')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.find('[aria-live="polite"]').text()).toBe('A skill can have at most 5 characters.')
    expect(wrapper.find('input').element.value).toBe('laravel-x')
  })

  it('refuses a new skill once the list is full', async () => {
    const wrapper = mountSkills(['vue', 'node'], { max: 2 })
    await wrapper.find('input').setValue('laravel')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.find('[aria-live="polite"]').text()).toBe(
      'You can add at most 2 skills. Remove one first.',
    )
  })

  it('removes a chip from its remove button', async () => {
    const wrapper = mountSkills(['vue', 'node'])
    await wrapper.find('button[aria-label="Remove skill vue"]').trigger('click')
    expect(wrapper.emitted('update:modelValue').at(-1)[0]).toEqual(['node'])
    expect(wrapper.find('[aria-live="polite"]').text()).toBe('Removed vue.')
  })
})
