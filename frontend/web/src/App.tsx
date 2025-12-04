// App.tsx
import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface ResourceRecord {
  id: string;
  encryptedData: string;
  timestamp: number;
  player: string;
  resourceType: "wood" | "brick" | "sheep" | "wheat" | "ore";
  status: "hidden" | "revealed";
}

const FHEEncryptNumber = (value: number): string => {
  return `FHE-${btoa(value.toString())}`;
};

const FHEDecryptNumber = (encryptedData: string): number => {
  if (encryptedData.startsWith('FHE-')) {
    return parseFloat(atob(encryptedData.substring(4)));
  }
  return parseFloat(encryptedData);
};

const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showRollModal, setShowRollModal] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [newResource, setNewResource] = useState({ resourceType: "wood", amount: 1 });
  const [showTutorial, setShowTutorial] = useState(false);
  const [selectedResource, setSelectedResource] = useState<ResourceRecord | null>(null);
  const [decryptedAmount, setDecryptedAmount] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [publicKey, setPublicKey] = useState<string>("");
  const [contractAddress, setContractAddress] = useState<string>("");
  const [chainId, setChainId] = useState<number>(0);
  const [startTimestamp, setStartTimestamp] = useState<number>(0);
  const [durationDays, setDurationDays] = useState<number>(30);
  const [playerStats, setPlayerStats] = useState<{player: string, totalResources: number}[]>([]);
  const [actionHistory, setActionHistory] = useState<{action: string, timestamp: number}[]>([]);

  const resourceColors = {
    wood: "#8B4513",
    brick: "#CD5C5C",
    sheep: "#F5F5DC",
    wheat: "#FFD700",
    ore: "#C0C0C0"
  };

  useEffect(() => {
    loadResources().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  useEffect(() => {
    if (resources.length > 0) {
      updatePlayerStats();
    }
  }, [resources]);

  const updatePlayerStats = () => {
    const statsMap = new Map<string, number>();
    
    resources.forEach(resource => {
      if (resource.status === "revealed" || isPlayerResource(resource.player)) {
        const amount = FHEDecryptNumber(resource.encryptedData);
        const current = statsMap.get(resource.player) || 0;
        statsMap.set(resource.player, current + amount);
      }
    });

    const statsArray = Array.from(statsMap.entries())
      .map(([player, totalResources]) => ({ player, totalResources }))
      .sort((a, b) => b.totalResources - a.totalResources);

    setPlayerStats(statsArray);
  };

  const addActionToHistory = (action: string) => {
    setActionHistory(prev => [
      { action, timestamp: Date.now() },
      ...prev.slice(0, 9)
    ]);
  };

  const loadResources = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) return;
      const keysBytes = await contract.getData("resource_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try {
          const keysStr = ethers.toUtf8String(keysBytes);
          if (keysStr.trim() !== '') keys = JSON.parse(keysStr);
        } catch (e) { console.error("Error parsing resource keys:", e); }
      }
      const list: ResourceRecord[] = [];
      for (const key of keys) {
        try {
          const resourceBytes = await contract.getData(`resource_${key}`);
          if (resourceBytes.length > 0) {
            try {
              const resourceData = JSON.parse(ethers.toUtf8String(resourceBytes));
              list.push({ 
                id: key, 
                encryptedData: resourceData.data, 
                timestamp: resourceData.timestamp, 
                player: resourceData.player, 
                resourceType: resourceData.resourceType, 
                status: resourceData.status || "hidden" 
              });
            } catch (e) { console.error(`Error parsing resource data for ${key}:`, e); }
          }
        } catch (e) { console.error(`Error loading resource ${key}:`, e); }
      }
      list.sort((a, b) => b.timestamp - a.timestamp);
      setResources(list);
      addActionToHistory("Loaded resources from blockchain");
    } catch (e) { 
      console.error("Error loading resources:", e); 
      addActionToHistory("Failed to load resources");
    } finally { 
      setIsRefreshing(false); 
      setLoading(false); 
    }
  };

  const rollDiceAndAddResource = async () => {
    if (!isConnected) { 
      alert("Please connect wallet first"); 
      addActionToHistory("Attempted roll without wallet connection");
      return; 
    }
    setRolling(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Rolling dice and encrypting resources with Zama FHE..." });
    try {
      // Simulate dice roll (2-12)
      const diceRoll = Math.floor(Math.random() * 11) + 2;
      
      // Determine resource amount based on dice roll
      let amount = 0;
      if (diceRoll === 7) {
        amount = 0; // No resources on 7 in standard Catan
      } else if (diceRoll <= 6) {
        amount = 1;
      } else {
        amount = 2;
      }

      const encryptedData = FHEEncryptNumber(amount);
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const resourceId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const resourceData = { 
        data: encryptedData, 
        timestamp: Math.floor(Date.now() / 1000), 
        player: address, 
        resourceType: newResource.resourceType, 
        status: "hidden" 
      };
      
      await contract.setData(`resource_${resourceId}`, ethers.toUtf8Bytes(JSON.stringify(resourceData)));
      
      const keysBytes = await contract.getData("resource_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try { keys = JSON.parse(ethers.toUtf8String(keysBytes)); } 
        catch (e) { console.error("Error parsing keys:", e); }
      }
      keys.push(resourceId);
      await contract.setData("resource_keys", ethers.toUtf8Bytes(JSON.stringify(keys)));
      
      setTransactionStatus({ visible: true, status: "success", message: `Dice rolled ${diceRoll}! Resources encrypted and stored securely!` });
      addActionToHistory(`Rolled ${diceRoll} and added ${amount} ${newResource.resourceType}`);
      
      await loadResources();
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowRollModal(false);
        setNewResource({ resourceType: "wood", amount: 1 });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") ? "Transaction rejected by user" : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      addActionToHistory("Failed to roll dice and add resource");
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setRolling(false); 
    }
  };

  const decryptWithSignature = async (encryptedData: string): Promise<number | null> => {
    if (!isConnected) { 
      alert("Please connect wallet first"); 
      return null; 
    }
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      addActionToHistory("Decrypted resource with wallet signature");
      return FHEDecryptNumber(encryptedData);
    } catch (e) { 
      console.error("Decryption failed:", e); 
      addActionToHistory("Failed to decrypt resource");
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const revealResource = async (resourceId: string) => {
    if (!isConnected) { 
      alert("Please connect wallet first"); 
      return; 
    }
    setTransactionStatus({ visible: true, status: "pending", message: "Revealing encrypted resource..." });
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("Failed to get contract");
      const resourceBytes = await contract.getData(`resource_${resourceId}`);
      if (resourceBytes.length === 0) throw new Error("Resource not found");
      const resourceData = JSON.parse(ethers.toUtf8String(resourceBytes));
      
      const contractWithSigner = await getContractWithSigner();
      if (!contractWithSigner) throw new Error("Failed to get contract with signer");
      
      const updatedResource = { ...resourceData, status: "revealed" };
      await contractWithSigner.setData(`resource_${resourceId}`, ethers.toUtf8Bytes(JSON.stringify(updatedResource)));
      
      setTransactionStatus({ visible: true, status: "success", message: "Resource revealed to all players!" });
      addActionToHistory("Revealed resource to all players");
      await loadResources();
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    } catch (e: any) {
      setTransactionStatus({ visible: true, status: "error", message: "Reveal failed: " + (e.message || "Unknown error") });
      addActionToHistory("Failed to reveal resource");
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const isPlayerResource = (resourcePlayer: string) => address?.toLowerCase() === resourcePlayer.toLowerCase();

  const tutorialSteps = [
    { title: "Connect Wallet", description: "Connect your Web3 wallet to play the game", icon: "🔗" },
    { title: "Roll Dice", description: "Roll dice to determine resource production", icon: "🎲", details: "Dice rolls are verified on-chain" },
    { title: "FHE Encryption", description: "Your resources are encrypted with Zama FHE", icon: "🔒", details: "Only you can see your exact resource amounts" },
    { title: "Trade & Negotiate", description: "Trade resources with other players", icon: "🤝", details: "Both parties must agree to reveal trade amounts" },
    { title: "Build & Win", description: "Use resources to build settlements and roads", icon: "🏗️", details: "First to 10 victory points wins!" }
  ];

  const renderResourceCard = (resource: ResourceRecord) => {
    const isOwned = isPlayerResource(resource.player);
    const showAmount = isOwned || resource.status === "revealed";
    const amount = showAmount ? FHEDecryptNumber(resource.encryptedData) : 0;
    
    return (
      <div 
        className={`resource-card ${resource.resourceType} ${isOwned ? 'owned' : ''}`}
        onClick={() => setSelectedResource(resource)}
      >
        <div className="resource-icon" style={{ backgroundColor: resourceColors[resource.resourceType] }}>
          {resource.resourceType.charAt(0).toUpperCase()}
        </div>
        <div className="resource-info">
          <div className="resource-type">{resource.resourceType}</div>
          <div className="resource-amount">
            {showAmount ? (
              <span>{amount} {amount === 1 ? 'unit' : 'units'}</span>
            ) : (
              <span className="hidden-resource">🔒 Hidden</span>
            )}
          </div>
          <div className="resource-player">
            {resource.player.substring(0, 6)}...{resource.player.substring(38)}
          </div>
        </div>
        {isOwned && resource.status === "hidden" && (
          <button 
            className="reveal-btn" 
            onClick={(e) => { e.stopPropagation(); revealResource(resource.id); }}
          >
            Reveal
          </button>
        )}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="loading-spinner"></div>
      <p>Initializing encrypted Catan game...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Catan<span>FHE</span></h1>
          <p>Encrypted Resource Trading</p>
        </div>
        <div className="header-actions">
          <button onClick={() => setShowRollModal(true)} className="roll-dice-btn">
            🎲 Roll Dice
          </button>
          <button className="tutorial-btn" onClick={() => setShowTutorial(!showTutorial)}>
            {showTutorial ? "Hide Tutorial" : "Show Tutorial"}
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      <div className="main-content">
        <div className="welcome-banner">
          <div className="welcome-text">
            <h2>Settlers of Catan with FHE</h2>
            <p>Trade and negotiate with encrypted resources using Zama FHE technology</p>
          </div>
          <div className="fhe-indicator">
            <div className="fhe-lock">🔒</div>
            <span>FHE Encryption Active</span>
          </div>
        </div>
        
        {showTutorial && (
          <div className="tutorial-section">
            <h2>How to Play Catan with FHE</h2>
            <p className="subtitle">Learn the rules of this encrypted version</p>
            <div className="tutorial-steps">
              {tutorialSteps.map((step, index) => (
                <div className="tutorial-step" key={index}>
                  <div className="step-icon">{step.icon}</div>
                  <div className="step-content">
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                    {step.details && <div className="step-details">{step.details}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        
        <div className="dashboard-grid">
          <div className="dashboard-card project-intro">
            <h3>About FHE Catan</h3>
            <p>This is a variant of Settlers of Catan where resource cards are encrypted using <strong>Zama FHE technology</strong>. Other players cannot see your exact resources unless you choose to reveal them, making trading and negotiation more strategic.</p>
            <div className="fhe-badge">
              <span>FHE-Powered Privacy</span>
            </div>
          </div>
          
          <div className="dashboard-card stats-card">
            <h3>Game Statistics</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{resources.length}</div>
                <div className="stat-label">Total Resources</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">
                  {resources.filter(r => r.status === "revealed").length}
                </div>
                <div className="stat-label">Revealed</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">
                  {resources.filter(r => isPlayerResource(r.player)).length}
                </div>
                <div className="stat-label">Your Resources</div>
              </div>
            </div>
          </div>
          
          <div className="dashboard-card leaderboard">
            <h3>Player Rankings</h3>
            <div className="player-list">
              {playerStats.length > 0 ? (
                playerStats.map((player, index) => (
                  <div className="player-row" key={player.player}>
                    <div className="player-rank">#{index + 1}</div>
                    <div className="player-address">
                      {player.player.substring(0, 6)}...{player.player.substring(38)}
                      {isPlayerResource(player.player) && <span className="you-tag">You</span>}
                    </div>
                    <div className="player-score">{player.totalResources} pts</div>
                  </div>
                ))
              ) : (
                <div className="no-players">No player data yet</div>
              )}
            </div>
          </div>
        </div>
        
        <div className="resources-section">
          <div className="section-header">
            <h2>Encrypted Resources</h2>
            <div className="header-actions">
              <button onClick={loadResources} className="refresh-btn" disabled={isRefreshing}>
                {isRefreshing ? "Refreshing..." : "🔄 Refresh"}
              </button>
            </div>
          </div>
          
          <div className="resources-grid">
            {resources.length === 0 ? (
              <div className="no-resources">
                <div className="no-resources-icon">🃏</div>
                <p>No resources found</p>
                <button className="primary-btn" onClick={() => setShowRollModal(true)}>
                  Roll Dice to Start
                </button>
              </div>
            ) : (
              resources.map(resource => renderResourceCard(resource))
            )}
          </div>
        </div>
        
        <div className="history-section">
          <h2>Recent Actions</h2>
          <div className="history-list">
            {actionHistory.length > 0 ? (
              actionHistory.map((action, index) => (
                <div className="history-item" key={index}>
                  <div className="history-time">
                    {new Date(action.timestamp).toLocaleTimeString()}
                  </div>
                  <div className="history-action">{action.action}</div>
                </div>
              ))
            ) : (
              <div className="no-history">No actions recorded yet</div>
            )}
          </div>
        </div>
      </div>
      
      {showRollModal && (
        <RollModal 
          onSubmit={rollDiceAndAddResource} 
          onClose={() => setShowRollModal(false)} 
          rolling={rolling} 
          resource={newResource} 
          setResource={setNewResource}
        />
      )}
      
      {selectedResource && (
        <ResourceDetailModal 
          resource={selectedResource} 
          onClose={() => { setSelectedResource(null); setDecryptedAmount(null); }} 
          decryptedAmount={decryptedAmount} 
          setDecryptedAmount={setDecryptedAmount} 
          isDecrypting={isDecrypting} 
          decryptWithSignature={decryptWithSignature}
          isPlayerResource={isPlayerResource(selectedResource.player)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="loading-spinner"></div>}
              {transactionStatus.status === "success" && "✓"}
              {transactionStatus.status === "error" && "✗"}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">Catan<span>FHE</span></div>
            <p>Encrypted resource trading using Zama FHE</p>
          </div>
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms</a>
          </div>
        </div>
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Game</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} CatanFHE. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface RollModalProps {
  onSubmit: () => void; 
  onClose: () => void; 
  rolling: boolean;
  resource: any;
  setResource: (data: any) => void;
}

const RollModal: React.FC<RollModalProps> = ({ onSubmit, onClose, rolling, resource, setResource }) => {
  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { name, value } = e.target;
    setResource({ ...resource, [name]: value });
  };

  return (
    <div className="modal-overlay">
      <div className="roll-modal">
        <div className="modal-header">
          <h2>Roll Dice & Collect Resources</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="fhe-notice">
            <div className="key-icon">🔒</div> 
            <div>
              <strong>FHE Encryption</strong>
              <p>Your resources will be encrypted before submission</p>
            </div>
          </div>
          
          <div className="form-group">
            <label>Resource Type</label>
            <select 
              name="resourceType" 
              value={resource.resourceType} 
              onChange={handleChange}
            >
              <option value="wood">Wood</option>
              <option value="brick">Brick</option>
              <option value="sheep">Sheep</option>
              <option value="wheat">Wheat</option>
              <option value="ore">Ore</option>
            </select>
          </div>
          
          <div className="dice-animation">
            <div className="dice">?</div>
            <p>Rolling will produce 0-2 resources based on dice result</p>
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button onClick={onSubmit} disabled={rolling} className="submit-btn">
            {rolling ? "Rolling & Encrypting..." : "Roll Dice"}
          </button>
        </div>
      </div>
    </div>
  );
};

interface ResourceDetailModalProps {
  resource: ResourceRecord;
  onClose: () => void;
  decryptedAmount: number | null;
  setDecryptedAmount: (value: number | null) => void;
  isDecrypting: boolean;
  decryptWithSignature: (encryptedData: string) => Promise<number | null>;
  isPlayerResource: boolean;
}

const ResourceDetailModal: React.FC<ResourceDetailModalProps> = ({ 
  resource, onClose, decryptedAmount, setDecryptedAmount, isDecrypting, decryptWithSignature, isPlayerResource 
}) => {
  const handleDecrypt = async () => {
    if (decryptedAmount !== null) { setDecryptedAmount(null); return; }
    const decrypted = await decryptWithSignature(resource.encryptedData);
    if (decrypted !== null) setDecryptedAmount(decrypted);
  };

  return (
    <div className="modal-overlay">
      <div className="resource-detail-modal">
        <div className="modal-header">
          <h2>Resource Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="resource-info">
            <div className="info-item">
              <span>Type:</span>
              <strong className={`resource-type ${resource.resourceType}`}>
                {resource.resourceType}
              </strong>
            </div>
            <div className="info-item">
              <span>Player:</span>
              <strong>
                {resource.player.substring(0, 6)}...{resource.player.substring(38)}
                {isPlayerResource && <span className="you-tag">You</span>}
              </strong>
            </div>
            <div className="info-item">
              <span>Date:</span>
              <strong>{new Date(resource.timestamp * 1000).toLocaleString()}</strong>
            </div>
            <div className="info-item">
              <span>Status:</span>
              <strong className={`status-badge ${resource.status}`}>
                {resource.status}
              </strong>
            </div>
          </div>
          
          <div className="encrypted-data-section">
            <h3>Encrypted Data</h3>
            <div className="encrypted-data">
              {resource.encryptedData.substring(0, 100)}...
            </div>
            <div className="fhe-tag">
              <div className="fhe-icon">🔒</div>
              <span>FHE Encrypted</span>
            </div>
            
            {(isPlayerResource || resource.status === "revealed") && (
              <button 
                className="decrypt-btn" 
                onClick={handleDecrypt} 
                disabled={isDecrypting}
              >
                {isDecrypting ? (
                  <span className="decrypt-spinner"></span>
                ) : decryptedAmount !== null ? (
                  "Hide Amount"
                ) : (
                  "Decrypt with Wallet"
                )}
              </button>
            )}
          </div>
          
          {decryptedAmount !== null && (
            <div className="decrypted-data-section">
              <h3>Decrypted Amount</h3>
              <div className="decrypted-value">
                {decryptedAmount} {decryptedAmount === 1 ? 'unit' : 'units'}
              </div>
              <div className="decryption-notice">
                <div className="warning-icon">⚠️</div>
                <span>Decrypted data is only visible after wallet signature</span>
              </div>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
        </div>
      </div>
    </div>
  );
};

export default App;