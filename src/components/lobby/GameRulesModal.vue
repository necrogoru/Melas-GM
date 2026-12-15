<script setup lang="ts">
import SalBadge from '@/components/sal-ui/SalBadge.vue'
import SalButton from '@/components/sal-ui/SalButton.vue'
import SalModal from '@/components/sal-ui/SalModal.vue'
import { useLocale } from '@/composables/game/useLocale'

const open = defineModel<boolean>('open', { default: false })
const { messages } = useLocale()

const OFFICIAL_RULES_URL =
  'https://www.ultraboardgames.com/salem/game-rules.php?utm_source=chatgpt.com'
</script>

<template>
  <SalModal
    v-model:open="open"
    :title="messages.guide.title"
    manage-focus>
    <div class="rules-guide">
      <section class="rules-guide__section">
        <div class="rules-guide__badges">
          <SalBadge
            tone="accent"
            size="sm">
            {{ messages.guide.townGoalBadge }}
          </SalBadge>

          <SalBadge
            tone="danger"
            size="sm">
            {{ messages.guide.witchesGoalBadge }}
          </SalBadge>
        </div>
      </section>

      <section class="rules-guide__section">
        <h3 class="rules-guide__heading">
          {{ messages.guide.dawnHeading }}
        </h3>

        <p class="rules-guide__text">
          <template
            v-for="(segment, index) in messages.guide.dawnBody"
            :key="index">
            <template v-if="typeof segment === 'string'">
              {{ segment }}
            </template>

            <strong v-else-if="segment.tone === 'strong'">{{ segment.text }}</strong>

            <em v-else>{{ segment.text }}</em>
          </template>
        </p>

        <table
          class="rules-guide__table"
          :aria-label="messages.guide.tableAriaLabel">
          <thead>
            <tr>
              <th>{{ messages.guide.tablePlayersHeader }}</th>

              <th>{{ messages.guide.tableWitchCardsHeader }}</th>

              <th>{{ messages.guide.tableDawnWitchesHeader }}</th>
            </tr>
          </thead>

          <tbody>
            <tr>
              <td>4–5</td>

              <td>1</td>

              <td>1</td>
            </tr>

            <tr>
              <td>6–12</td>

              <td>2</td>

              <td>1–2</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="rules-guide__section">
        <h3 class="rules-guide__heading">
          {{ messages.guide.dayHeading }}
        </h3>

        <ul class="rules-guide__list">
          <li
            v-for="(rule, ruleIndex) in messages.guide.dayRules"
            :key="ruleIndex">
            <template
              v-for="(segment, segIndex) in rule"
              :key="segIndex">
              <template v-if="typeof segment === 'string'">
                {{ segment }}
              </template>

              <strong v-else-if="segment.tone === 'strong'">{{ segment.text }}</strong>

              <em v-else>{{ segment.text }}</em>
            </template>
          </li>
        </ul>
      </section>

      <section class="rules-guide__section">
        <h3 class="rules-guide__heading">
          {{ messages.guide.nightHeading }}
        </h3>

        <ul class="rules-guide__list">
          <li
            v-for="(rule, ruleIndex) in messages.guide.nightRules"
            :key="ruleIndex">
            <template
              v-for="(segment, segIndex) in rule"
              :key="segIndex">
              <template v-if="typeof segment === 'string'">
                {{ segment }}
              </template>

              <strong v-else-if="segment.tone === 'strong'">{{ segment.text }}</strong>

              <em v-else>{{ segment.text }}</em>
            </template>
          </li>
        </ul>
      </section>

      <a
        class="rules-guide__link"
        :href="OFFICIAL_RULES_URL"
        target="_blank"
        rel="noopener noreferrer">
        {{ messages.guide.fullRulesLink }}
      </a>
    </div>

    <template #footer>
      <SalButton
        variant="primary"
        block
        @click="open = false">
        {{ messages.guide.acknowledge }}
      </SalButton>
    </template>
  </SalModal>
</template>

<style scoped>
.rules-guide {
  display: flex;
  flex-direction: column;
  gap: var(--sal-space-3);
}

.rules-guide__badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sal-space-2);
}

.rules-guide__section {
  display: flex;
  flex-direction: column;
  gap: var(--sal-space-2);
  padding: var(--sal-space-3);
  background-color: var(--sal-surface-panel);
  border: var(--sal-border-width-thin) solid var(--sal-border-hud);
  border-radius: var(--sal-radius-sm);
  box-shadow: var(--sal-shadow-bevel);
}

.rules-guide__heading {
  margin: 0;
  font-family: var(--sal-font-display);
  font-size: var(--sal-font-size-sm);
  font-weight: var(--sal-font-weight-bold);
  color: var(--sal-accent-primary-hover);
}

.rules-guide__text,
.rules-guide__list {
  margin: 0;
  font-size: var(--sal-font-size-sm);
  line-height: 1.45;
  color: var(--sal-text-primary);
}

.rules-guide__list {
  padding-left: var(--sal-space-4);
  display: flex;
  flex-direction: column;
  gap: var(--sal-space-1);
}

.rules-guide__table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  margin-top: var(--sal-space-1);
  font-family: var(--sal-font-mono);
  font-size: var(--sal-font-size-xs);
  color: var(--sal-text-primary);
  background-color: var(--sal-surface-inset);
  border: var(--sal-border-width-thin) solid var(--sal-border-hud);
  border-radius: var(--sal-radius-pixel);
  overflow: hidden;
}

.rules-guide__table th,
.rules-guide__table td {
  padding: var(--sal-space-2) var(--sal-space-1);
  text-align: left;
  border-bottom: var(--sal-border-width-thin) solid var(--sal-border-subtle);
  overflow-wrap: anywhere;
}

.rules-guide__table th {
  background-color: var(--sal-surface-header);
  color: var(--sal-text-secondary);
  font-weight: var(--sal-font-weight-bold);
  letter-spacing: normal;
  text-transform: uppercase;
}

.rules-guide__table tbody tr:last-child td {
  border-bottom: none;
}

.rules-guide__link {
  display: inline-flex;
  align-items: center;
  gap: var(--sal-space-1);
  margin-top: var(--sal-space-1);
  font-family: var(--sal-font-mono);
  font-size: var(--sal-font-size-xs);
  font-weight: var(--sal-font-weight-semibold);
  color: var(--sal-accent-primary-hover);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.rules-guide__link:focus-visible {
  outline: var(--sal-focus-ring);
  outline-offset: var(--sal-focus-offset);
}
</style>
