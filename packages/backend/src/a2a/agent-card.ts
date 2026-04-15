import { AgentCard } from './types';

class AgentCardRegistry {
  private cards: Map<string, AgentCard> = new Map();

  register(card: AgentCard): void {
    this.cards.set(card.name, card);
    console.log(`   🤖 Agent Registered: ${card.name} [${card.role}]`);
  }

  getCard(name: string): AgentCard | undefined {
    return this.cards.get(name);
  }

  listAgents(): AgentCard[] {
    return Array.from(this.cards.values());
  }

  getAgentByCapability(capabilityName: string): AgentCard[] {
    return this.listAgents().filter(agent => 
      agent.capabilities.some(cap => cap.name === capabilityName)
    );
  }
}

export const agentRegistry = new AgentCardRegistry();
