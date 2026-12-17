import Button from '../../../components/Form/Button';
import Modal from '../../../components/Global/Modal/Modal';
import styles from './SwapAndMintDisabledModal.module.css';

interface PropsIF {
    networkName: string;
    onClose: () => void;
}

// also rendered by NetworkSunsetModal, which replaces this modal on
// networks that are being sunset
export function SwapAndMintDisabledDetails(props: { networkName: string }) {
    return (
        <>
            <p>
                Swaps and new liquidity positions are currently disabled on{' '}
                {props.networkName}.
            </p>
            <p>
                Range and ambient positions can still be withdrawn to your
                wallet. Limit orders and exchange balances cannot be withdrawn
                at this time.
            </p>
        </>
    );
}

export default function SwapAndMintDisabledModal(props: PropsIF) {
    const { networkName, onClose } = props;

    return (
        <Modal onClose={onClose} title='Swaps & Mints Disabled'>
            <div className={styles.container}>
                <SwapAndMintDisabledDetails networkName={networkName} />
                <Button
                    idForDOM='acknowledge_swap_and_mint_disabled_button'
                    flat
                    title='Got it'
                    action={onClose}
                />
            </div>
        </Modal>
    );
}
