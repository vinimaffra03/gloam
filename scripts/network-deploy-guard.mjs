export function assertNetworkDeployAllowed(command, networkId, sourceEnv = process.env) {
  if (command !== 'deploy' || networkId === 'undeployed') return;
  if (sourceEnv.GLOAM_ALLOW_TESTNET_DEPLOY === 'true') return;

  throw new Error(
    `Deploy to ${networkId} is blocked. Set GLOAM_ALLOW_TESTNET_DEPLOY=true for this command only after explicit approval.`,
  );
}
