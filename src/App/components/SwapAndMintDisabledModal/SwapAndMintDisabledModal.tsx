import Button from '../../../components/Form/Button';
import Modal from '../../../components/Global/Modal/Modal';
import styles from './SwapAndMintDisabledModal.module.css';

interface PropsIF {
    networkName: string;
    onClose: () => void;
}

export default function SwapAndMintDisabledModal(props: PropsIF) {
    const { networkName, onClose } = props;

    return (
        <Modal onClose={onClose} title='Swaps & Mints Disabled'>
            <div className={styles.container}>
                <p>
                    Swaps and new liquidity positions are currently disabled on{' '}
                    {networkName}.
                </p>
                <p>
                    Range and ambient positions can still be withdrawn to your
                    wallet. Limit orders and exchange balances cannot be
                    withdrawn at this time.
                </p>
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
