import Button from '../../../components/Form/Button';
import Modal from '../../../components/Global/Modal/Modal';
import { SwapAndMintDisabledDetails } from '../SwapAndMintDisabledModal/SwapAndMintDisabledModal';
import styles from './NetworkSunsetModal.module.css';

interface PropsIF {
    networkName: string;
    notice: string;
    swapAndMintDisabled: boolean;
    onClose: () => void;
    onDontShowAgain: () => void;
}

export default function NetworkSunsetModal(props: PropsIF) {
    const {
        networkName,
        notice,
        swapAndMintDisabled,
        onClose,
        onDontShowAgain,
    } = props;

    return (
        <Modal onClose={onClose} title={`${networkName} Support Ending`}>
            <div className={styles.container}>
                <p>{notice}</p>
                {swapAndMintDisabled && (
                    <SwapAndMintDisabledDetails networkName={networkName} />
                )}
                <div className={styles.actions}>
                    <Button
                        idForDOM='dismiss_network_sunset_notice_button'
                        flat
                        title='Got it'
                        action={onClose}
                    />
                    <button
                        id='hide_network_sunset_notice_button'
                        className={styles.dontShowAgain}
                        onClick={onDontShowAgain}
                    >
                        Don&apos;t show again
                    </button>
                </div>
            </div>
        </Modal>
    );
}
