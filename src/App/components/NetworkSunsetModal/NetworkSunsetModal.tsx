import { NetworkIF } from '../../../ambient-utils/types';
import Button from '../../../components/Form/Button';
import Modal from '../../../components/Global/Modal/Modal';
import { SwapAndMintDisabledDetails } from '../SwapAndMintDisabledModal/SwapAndMintDisabledModal';
import styles from './NetworkSunsetModal.module.css';

interface PropsIF {
    networkName: string;
    notice: NonNullable<NetworkIF['sunsetNotice']>;
    swapAndMintDisabled: boolean;
    onClose: () => void;
}

export default function NetworkSunsetModal(props: PropsIF) {
    const { networkName, notice, swapAndMintDisabled, onClose } = props;

    return (
        <Modal onClose={onClose} title={`${networkName} Support Ending`}>
            <div className={styles.container}>
                {notice.withdrawBy && (
                    <p className={styles.deadline}>
                        Final deadline to withdraw:{' '}
                        <strong>{notice.withdrawBy}</strong>
                    </p>
                )}
                <p>{notice.message}</p>
                {swapAndMintDisabled && (
                    <SwapAndMintDisabledDetails networkName={networkName} />
                )}
                <Button
                    idForDOM='dismiss_network_sunset_notice_button'
                    flat
                    title='Got it'
                    action={onClose}
                />
            </div>
        </Modal>
    );
}
