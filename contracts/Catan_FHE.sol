pragma solidity ^0.8.24;
import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract CatanFHE is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    error NotOwner();
    error NotProvider();
    error Paused();
    error InvalidState();
    error TooFrequent();
    error BatchClosed();
    error BatchFull();
    error InvalidBatch();
    error InvalidRequest();

    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event Paused();
    event Unpaused();
    event CooldownUpdated(uint256 newCooldown);
    event BatchOpened(uint256 indexed batchId, address indexed opener);
    event BatchClosed(uint256 indexed batchId, address indexed closer);
    event ResourceSubmitted(address indexed player, uint256 indexed batchId, bytes32 encryptedResource);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed batchId, bytes32 stateHash);
    event DecryptionComplete(uint256 indexed requestId, uint256 indexed batchId, uint256 totalResources);
    event TradeCompleted(address indexed playerA, address indexed playerB, bytes32 encryptedTradeDetails);

    bool public paused;
    uint256 public cooldownSeconds;
    uint256 public currentBatchId;
    uint256 public constant MAX_BATCH_SIZE = 100;

    mapping(address => bool) public isProvider;
    mapping(address => uint256) public lastActionAt;
    mapping(uint256 => Batch) public batches;
    mapping(uint256 => DecryptionContext) public decryptionContexts;
    mapping(address => mapping(uint256 => euint32)) public encryptedResources;
    mapping(address => mapping(address => ebool)) public encryptedTradeApprovals;

    struct Batch {
        bool isOpen;
        uint256 resourceCount;
        address[] players;
        euint32 totalResources;
    }

    struct DecryptionContext {
        uint256 batchId;
        bytes32 stateHash;
        bool processed;
    }

    modifier onlyOwner() {
        if (msg.sender != owner()) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    modifier checkCooldown() {
        if (block.timestamp < lastActionAt[msg.sender] + cooldownSeconds) {
            revert TooFrequent();
        }
        lastActionAt[msg.sender] = block.timestamp;
        _;
    }

    constructor() {
        cooldownSeconds = 30;
        _transferOwnership(msg.sender);
    }

    function addProvider(address provider) external onlyOwner {
        if (!isProvider[provider]) {
            isProvider[provider] = true;
            emit ProviderAdded(provider);
        }
    }

    function removeProvider(address provider) external onlyOwner {
        if (isProvider[provider]) {
            isProvider[provider] = false;
            emit ProviderRemoved(provider);
        }
    }

    function pause() external onlyOwner whenNotPaused {
        paused = true;
        emit Paused();
    }

    function unpause() external onlyOwner {
        paused = false;
        emit Unpaused();
    }

    function setCooldown(uint256 newCooldown) external onlyOwner {
        cooldownSeconds = newCooldown;
        emit CooldownUpdated(newCooldown);
    }

    function openBatch() external onlyProvider whenNotPaused checkCooldown {
        currentBatchId++;
        batches[currentBatchId] = Batch({
            isOpen: true,
            resourceCount: 0,
            players: new address[](0),
            totalResources: euint32(0)
        });
        emit BatchOpened(currentBatchId, msg.sender);
    }

    function closeBatch(uint256 batchId) external onlyProvider whenNotPaused {
        if (batchId != currentBatchId) revert InvalidBatch();
        Batch storage batch = batches[batchId];
        if (!batch.isOpen) revert BatchClosed();
        batch.isOpen = false;
        emit BatchClosed(batchId, msg.sender);
    }

    function submitEncryptedResource(euint32 encryptedResource) external whenNotPaused checkCooldown {
        if (currentBatchId == 0 || !batches[currentBatchId].isOpen) {
            revert BatchClosed();
        }
        Batch storage batch = batches[currentBatchId];
        if (batch.resourceCount >= MAX_BATCH_SIZE) {
            revert BatchFull();
        }
        encryptedResources[msg.sender][currentBatchId] = _initIfNeeded(encryptedResource);
        batch.players.push(msg.sender);
        batch.resourceCount++;
        batch.totalResources = FHE.add(batch.totalResources, encryptedResource);
        emit ResourceSubmitted(msg.sender, currentBatchId, FHE.toBytes32(encryptedResource));
    }

    function requestBatchDecryption(uint256 batchId) external whenNotPaused {
        if (batchId == 0 || batches[batchId].isOpen) revert InvalidBatch();
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(batches[batchId].totalResources);
        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = FHE.requestDecryption(cts, this.onBatchDecrypted.selector);
        decryptionContexts[requestId] = DecryptionContext({
            batchId: batchId,
            stateHash: stateHash,
            processed: false
        });
        emit DecryptionRequested(requestId, batchId, stateHash);
    }

    function onBatchDecrypted(uint256 requestId, bytes memory cleartexts, bytes memory proof) external {
        if (decryptionContexts[requestId].processed) revert InvalidRequest();
        DecryptionContext storage context = decryptionContexts[requestId];
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(batches[context.batchId].totalResources);
        bytes32 currHash = _hashCiphertexts(cts);
        if (currHash != context.stateHash) revert InvalidState();
        FHE.checkSignatures(requestId, cleartexts, proof);
        uint256 totalResources = abi.decode(cleartexts, (uint256));
        context.processed = true;
        emit DecryptionComplete(requestId, context.batchId, totalResources);
    }

    function proposeTrade(address counterparty, euint32 encryptedTradeDetails) external whenNotPaused {
        encryptedTradeApprovals[msg.sender][counterparty] = ebool(true);
        emit TradeCompleted(msg.sender, counterparty, FHE.toBytes32(encryptedTradeDetails));
    }

    function acceptTrade(address proposer) external whenNotPaused {
        encryptedTradeApprovals[proposer][msg.sender] = ebool(true);
        // Trade is now mutually approved; actual trade execution would happen off-chain
        emit TradeCompleted(proposer, msg.sender, bytes32(0));
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _initIfNeeded(euint32 x) internal pure returns (euint32) {
        if (!FHE.isInitialized(x)) {
            return FHE.asEuint32(0);
        }
        return x;
    }

    function _requireInitialized(euint32 x, string memory tag) internal pure {
        if (!FHE.isInitialized(x)) {
            revert(string(abi.encodePacked(tag, " not initialized")));
        }
    }

    function version() external pure returns (string memory) {
        return "1.0.0";
    }
}